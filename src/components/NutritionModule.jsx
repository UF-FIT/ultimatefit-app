import React, { useMemo, useState } from 'react';
import PageLoader from './PageLoader';
import DetailBar from './DetailBar';
import '../styles/nutrition-panel.css';
import {
  AlertTriangle, Apple, CalendarPlus, CheckCircle2, ChevronRight, ExternalLink,
  FileText, History, Info, Plus, Trash2, Upload, X
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  deleteNutritionDocument, refreshNutritionDocumentUrl, requestNutritionConsultation,
  updateNutritionConsultationRequestStatus, uploadNutritionDocument
} from '../lib/nutrition';

const fmtDate = value => value ? new Intl.DateTimeFormat('pt-PT', { dateStyle:'medium' }).format(new Date(value)) : '—';
const sizeLabel = bytes => !bytes ? '' : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const requestStatusLabel = { requested:'Pedido recebido', contacted:'Aluno contactado', scheduled:'Consulta agendada', completed:'Concluído', cancelled:'Cancelado' };

function Modal({ title, eyebrow, close, children, className='' }) {
  return <div className="overlay nutritionOverlay" onClick={close}>
    <div className={`modal nutritionModal ${className}`} onClick={event=>event.stopPropagation()}>
      <div className="title nutritionModalTitle"><div>{eyebrow&&<span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div><button className="iconButton" onClick={close} aria-label="Fechar"><X/></button></div>
      {children}
    </div>
  </div>;
}

export default function NutritionModule({ context = {} }) {
  const { data, currentUser, refreshNutrition, nutritionLoading, nutritionError } = useApp();
  const ownStudent = data.students.find(item => item.userId === currentUser.id);
  const [selectedStudentId, setSelectedStudentId] = useState(context.studentId || ownStudent?.id || '');
  const [showUpload, setShowUpload] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showConsultationRequest, setShowConsultationRequest] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [uploadFor, setUploadFor] = useState('');
  const [showAllPlans, setShowAllPlans] = useState(false);
  const [showAllMissing, setShowAllMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const isStudent = currentUser.role === 'aluno';
  const resolvedStudentId = isStudent ? ownStudent?.id : (context.studentId || selectedStudentId);
  const targetStudent = data.students.find(item => item.id === resolvedStudentId);

  const visibleItems = useMemo(() => {
    const sid = isStudent ? ownStudent?.id : (context.studentId || selectedStudentId);
    return sid ? data.nutrition.filter(item => item.studentId === sid) : data.nutrition;
  }, [data.nutrition, isStudent, ownStudent?.id, context.studentId, selectedStudentId]);

  const currentItems = useMemo(() => visibleItems.filter(item => item.isCurrent !== false), [visibleItems]);
  const historicalItems = useMemo(() => visibleItems.filter(item => item.isCurrent === false), [visibleItems]);
  const currentItem = resolvedStudentId ? currentItems[0] || null : null;
  const ownRequest = isStudent ? (data.nutritionConsultationRequests || []).find(item => item.studentId === ownStudent?.id && !['completed','cancelled'].includes(item.status)) : null;
  const visibleRequests = useMemo(() => {
    if (isStudent) return [];
    const sid = context.studentId || selectedStudentId;
    return (data.nutritionConsultationRequests || []).filter(item => !sid || item.studentId === sid);
  }, [data.nutritionConsultationRequests, isStudent, context.studentId, selectedStudentId]);

  async function upload(event) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      if (isStudent) throw new Error('Apenas a equipa ULTIMATE FIT pode adicionar planos alimentares.');
      const form = new FormData(event.currentTarget);
      const studentId = context.studentId || form.get('studentId') || selectedStudentId;
      await uploadNutritionDocument({ studentId, title:form.get('title'), notes:form.get('notes'), file:form.get('file') });
      await refreshNutrition(); setShowUpload(false); setNotice(currentItem ? 'Plano alimentar substituído. A versão anterior ficou guardada no histórico.' : 'Plano alimentar guardado na app.');
      if (!selectedStudentId && studentId) setSelectedStudentId(studentId);
    } catch (err) { setError(err.message || 'Não foi possível carregar o PDF.'); }
    finally { setSaving(false); }
  }

  async function requestConsultation(event) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const form = new FormData(event.currentTarget);
      await requestNutritionConsultation({ studentId: ownStudent?.id, message: form.get('message') });
      await refreshNutrition(); setShowConsultationRequest(false);
      setNotice('Pedido enviado. A equipa ULTIMATE FIT entrará em contacto contigo para combinar a consulta.');
    } catch (err) { setError(err.message || 'Não foi possível enviar o pedido.'); }
    finally { setSaving(false); }
  }

  async function changeRequestStatus(request, status) {
    try {
      await updateNutritionConsultationRequestStatus({ id:request.id, status });
      await refreshNutrition(); setNotice('Estado do pedido atualizado.'); setError('');
    } catch (err) { setError(err.message || 'Não foi possível atualizar o pedido.'); }
  }

  async function openDocument(item) {
    if (!item) return;
    let url = item.url;
    if (!url) url = await refreshNutritionDocumentUrl(item);
    if (!url) { setError('Não foi possível abrir este PDF.'); return; }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function remove(item) {
    if (!window.confirm(`Eliminar definitivamente “${item.title}”? O PDF também será removido do armazenamento.`)) return;
    try { await deleteNutritionDocument(item); await refreshNutrition(); setNotice('Documento eliminado.'); setError(''); }
    catch (err) { setError(err.message || 'Não foi possível eliminar o documento.'); }
  }

  const canUpload = !isStudent && Boolean(context.studentId ? targetStudent : true);
  const studentOptions = data.students.filter(student=>!student.deletedAt);
  const historyForModal = resolvedStudentId ? visibleItems : data.nutrition;

  const activeStudents = studentOptions.filter(student => student.active !== false);
  const planByStudent = useMemo(() => {
    const map = new Map();
    data.nutrition.filter(item => item.isCurrent !== false).forEach(item => {
      const prev = map.get(item.studentId);
      if (!prev || String(item.createdAt) > String(prev.createdAt)) map.set(item.studentId, item);
    });
    return map;
  }, [data.nutrition]);
  const withPlan = useMemo(() => [...planByStudent.values()].sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt))), [planByStudent]);
  const withoutPlan = activeStudents.filter(student => !planByStudent.has(student.id));
  const openRequests = visibleRequests.filter(item => !['completed','cancelled'].includes(item.status));
  const nameOf = id => data.students.find(item => item.id === id)?.name || 'Aluno';
  const initialsOf = id => nameOf(id).split(' ').filter(Boolean).map(part => part[0]).slice(0, 2).join('').toUpperCase();
  const shortDate = value => value ? new Intl.DateTimeFormat('pt-PT', { day:'2-digit', month:'2-digit' }).format(new Date(value)) : '';
  const detailMode = isStudent || Boolean(resolvedStudentId);
  const versions = visibleItems.slice().sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));

  const banners = <>
    {notice&&<div className="successBanner"><CheckCircle2 size={18}/>{notice}</div>}
    {(error||nutritionError)&&<div className="errorBanner"><AlertTriangle size={18}/>{error||nutritionError}</div>}
  </>;

  if (nutritionLoading && !data.nutrition.length) return <div className="nutritionPage nutritionPageV3"><PageLoader/></div>;

  return <div className="nutritionPage nutritionPageV3">
    {detailMode && !isStudent && <DetailBar title={`Nutrição · ${targetStudent?.name || 'Aluno'}`} backLabel="Voltar à nutrição" onBack={() => context.studentId ? window.history.back() : setSelectedStudentId('')}/>}
    <div className="ufNutHead">
      <h1>{detailMode && !isStudent ? (targetStudent?.name || 'Nutrição') : 'Nutrição'}</h1>
      <button type="button" className="ufNutRound" aria-label="Como funciona" onClick={()=>setShowInfo(true)}><Info size={18}/></button>
      {canUpload&&<button type="button" className="ufNutRound yellow" aria-label={currentItem?'Substituir plano alimentar':'Adicionar plano alimentar'} onClick={()=>{setUploadFor(resolvedStudentId||'');setShowUpload(true);}}><Plus size={22}/></button>}
    </div>
    {banners}

    {!detailMode ? <>
      <div className="ufNutStats">
        <div><small>COM PLANO</small><b>{withPlan.length}</b></div>
        <div><small>SEM PLANO</small><b>{withoutPlan.length}</b></div>
        <div className={openRequests.length?'hot':''}><small>PEDIDOS</small><b>{openRequests.length}</b></div>
      </div>

      {visibleRequests.length>0&&<>
        <div className="ufNutSec"><b>Pedidos de consulta</b></div>
        {visibleRequests.map(request=><div className="ufNutRow" key={request.id}>
          <i>{initialsOf(request.studentId)}</i>
          <div><b>{nameOf(request.studentId)}</b><small>{request.message?`“${request.message}”`:'Sem observações'} · {shortDate(request.createdAt)}</small></div>
          <select className={`ufNutStatus s-${request.status}`} aria-label="Estado do pedido" value={request.status} onChange={event=>changeRequestStatus(request,event.target.value)}>{Object.entries(requestStatusLabel).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
        </div>)}
      </>}

      <div className="ufNutSec"><b>Atualizados recentemente</b>{withPlan.length>4&&<button type="button" onClick={()=>setShowAllPlans(value=>!value)}>{showAllPlans?'Ver menos':'Ver todos ›'}</button>}</div>
      {withPlan.length ? (showAllPlans?withPlan:withPlan.slice(0,4)).map(item=><button type="button" className="ufNutRow" key={item.id} onClick={()=>setSelectedStudentId(item.studentId)}>
        <i>{initialsOf(item.studentId)}</i>
        <div><b>{nameOf(item.studentId)}</b><small>{item.title} · {shortDate(item.createdAt)}</small></div>
        <em className="ufNutPdf">PDF</em><ChevronRight size={18} className="ufNutChev"/>
      </button>) : <p className="ufNutEmpty">Ainda não há planos alimentares.</p>}

      <div className="ufNutSec"><b>Sem plano</b>{withoutPlan.length>3&&<button type="button" onClick={()=>setShowAllMissing(value=>!value)}>{showAllMissing?'Ver menos':`${withoutPlan.length} ›`}</button>}</div>
      {withoutPlan.length ? (showAllMissing?withoutPlan:withoutPlan.slice(0,3)).map(student=><div className="ufNutRow" key={student.id}>
        <i>{initialsOf(student.id)}</i>
        <div><b>{student.name}</b><small>Ainda sem plano alimentar</small></div>
        {canUpload&&<button type="button" className="ufNutAdd" aria-label={`Adicionar plano de ${student.name}`} onClick={()=>{setUploadFor(student.id);setShowUpload(true);}}><Plus size={18}/></button>}
      </div>) : <p className="ufNutEmpty">Todos os alunos ativos têm plano.</p>}
    </> : <>
      {currentItem ? <section className="ufNutPlan">
        <span className="ufNutKicker">PLANO ATUAL</span>
        <div className="ufNutDoc"><span className="ufNutPdfIcon">PDF</span><div><b>{currentItem.title}</b><small>Atualizado {fmtDate(currentItem.createdAt)}{currentItem.uploadedByName?` · ${currentItem.uploadedByName}`:''}{currentItem.fileSizeBytes?` · ${sizeLabel(currentItem.fileSizeBytes)}`:''}</small>{currentItem.notes&&<p>{currentItem.notes}</p>}</div></div>
        <button type="button" className="ufNutBtn yellow" onClick={()=>openDocument(currentItem)}><FileText size={17}/>Abrir PDF</button>
        <div className="ufNutTwo">
          {canUpload&&<button type="button" className="ufNutBtn" onClick={()=>{setUploadFor(resolvedStudentId||'');setShowUpload(true);}}><Upload size={16}/>Substituir</button>}
          <button type="button" className="ufNutBtn" onClick={()=>setShowHistory(true)}><History size={16}/>Histórico · {versions.length}</button>
        </div>
      </section> : <section className="ufNutPlan empty">
        <span className="ufNutEmptyIcon"><Apple size={26}/></span>
        <b>Ainda sem plano alimentar</b>
        <small>{isStudent?'Quando o teu plano for adicionado, aparece aqui.':'Adiciona o PDF mais recente do plano alimentar.'}</small>
        {canUpload?<button type="button" className="ufNutBtn yellow" onClick={()=>{setUploadFor(resolvedStudentId||'');setShowUpload(true);}}><Upload size={16}/>Adicionar PDF</button>
          : isStudent && (ownRequest ? <span className="ufNutReq">Pedido de consulta: {requestStatusLabel[ownRequest.status]||ownRequest.status}</span>
          : <button type="button" className="ufNutBtn yellow" onClick={()=>setShowConsultationRequest(true)}><CalendarPlus size={16}/>Pedir consulta de nutrição</button>)}
      </section>}

      {versions.length>1&&<>
        <div className="ufNutSec"><b>Versões anteriores</b></div>
        <div className="ufNutTimeline">{versions.map(item=><button type="button" key={item.id} className={item.isCurrent!==false?'cur':''} onClick={()=>openDocument(item)}><u/><span>{item.title}</span><small>{shortDate(item.createdAt)}</small></button>)}</div>
      </>}
      {!isStudent && visibleRequests.length>0 && <>
        <div className="ufNutSec"><b>Pedidos de consulta</b></div>
        {visibleRequests.map(request=><div className="ufNutRow" key={request.id}><i><CalendarPlus size={16}/></i><div><b>{shortDate(request.createdAt)}</b><small>{request.message||'Sem observações'}</small></div><select className={`ufNutStatus s-${request.status}`} aria-label="Estado do pedido" value={request.status} onChange={event=>changeRequestStatus(request,event.target.value)}>{Object.entries(requestStatusLabel).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>)}
      </>}
    </>}

    {showInfo&&<Modal title="Como funciona" eyebrow="NUTRIÇÃO" close={()=>setShowInfo(false)}>
      <div className="ufNutInfo">
        <p><b>Plano atual.</b> Guarda aqui o PDF mais recente do plano alimentar. Ao substituir, a versão anterior fica no histórico.</p>
        <p><b>O que inclui.</b> Consulta do PDF atual, histórico de versões, data de atualização e acesso pelos profissionais que acompanham o aluno.</p>
        <p><b>Nota.</b> Esta área centraliza a documentação nutricional. Não substitui avaliação, diagnóstico ou prescrição por nutricionista.</p>
      </div>
    </Modal>}

    {showHistory&&<Modal title="Histórico de planos" eyebrow="NUTRIÇÃO" close={()=>setShowHistory(false)} className="nutritionHistoryModal">
      <p className="nutritionHistoryIntro">{targetStudent?.name||(!resolvedStudentId?'Todos os alunos visíveis':'Planos alimentares')}</p>
      <div className="nutritionHistoryList">{historyForModal.length ? historyForModal.map(item=>{const student=data.students.find(s=>s.id===item.studentId);return <article className="nutritionHistoryItem" key={item.id}><div className={`nutritionHistoryDot ${item.isCurrent!==false?'current':''}`}/><div><div className="nutritionHistoryTitle"><b>{item.title}</b>{item.isCurrent!==false&&<span>ATUAL</span>}</div>{!resolvedStudentId&&<small>{student?.name||'Aluno'}</small>}<p>{fmtDate(item.createdAt)} · {item.uploadedByName}{item.fileSizeBytes?` · ${sizeLabel(item.fileSizeBytes)}`:''}</p></div><div className="nutritionHistoryActions"><button className="secondary" onClick={()=>openDocument(item)}><ExternalLink/>Abrir</button>{!isStudent&&<button className="iconDanger" onClick={()=>remove(item)} title="Eliminar definitivamente"><Trash2/></button>}</div></article>}) : <div className="nutritionHistoryEmpty"><History/><b>Sem versões anteriores</b><span>Quando substituíres um plano, a versão anterior ficará guardada aqui.</span></div>}</div>
    </Modal>}

    {showConsultationRequest&&isStudent&&<Modal title="Pedir consulta de nutrição" eyebrow="NUTRIÇÃO" close={()=>setShowConsultationRequest(false)}><form className="formGrid" onSubmit={requestConsultation}><div className="wide"><p>Envia o pedido à equipa ULTIMATE FIT. Entraremos em contacto contigo para combinar os próximos passos.</p></div><label className="wide">Observações <span style={{opacity:.6}}>(opcional)</span><textarea name="message" rows="4" maxLength="800" placeholder="Ex.: Prefiro consultas ao final do dia…"/></label><div className="modalActions wide"><button type="button" className="secondary" onClick={()=>setShowConsultationRequest(false)}>Cancelar</button><button className="primary" disabled={saving}>{saving?'A enviar…':'Enviar pedido'}</button></div></form></Modal>}

    {showUpload&&!isStudent&&<Modal title={currentItem?'Substituir plano alimentar':'Adicionar plano alimentar'} eyebrow="NUTRIÇÃO" close={()=>setShowUpload(false)}><form className="formGrid" onSubmit={upload}>{!context.studentId&&<label className="wide">Aluno<select name="studentId" required defaultValue={uploadFor||selectedStudentId}><option value="">Selecionar aluno</option>{studentOptions.map(student=><option value={student.id} key={student.id}>{student.name}</option>)}</select></label>}<label className="wide">Título<input name="title" required defaultValue={currentItem?`Plano alimentar · ${new Intl.DateTimeFormat('pt-PT',{month:'long',year:'numeric'}).format(new Date())}`:''} placeholder="Ex.: Plano alimentar · Setembro 2026"/></label><label className="wide">PDF<input name="file" type="file" accept="application/pdf,.pdf" required/></label><label className="wide">Notas<textarea name="notes" rows="3" placeholder="Ex.: Plano elaborado pela nutricionista / orientações principais…"/></label><div className="wide nutritionUploadNote"><Upload size={18}/><p>Apenas PDF, até 8 MB. O novo documento passa a ser o plano atual; a versão anterior permanece no histórico.</p></div><div className="modalActions wide"><button type="button" className="secondary" onClick={()=>setShowUpload(false)}>Cancelar</button><button className="primary" disabled={saving}>{saving?'A carregar…':currentItem?'Substituir PDF':'Guardar PDF'}</button></div></form></Modal>}
  </div>;
}
