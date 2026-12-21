import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { abpVideoLink, abpVideoThumbnail, normalizeAbpVideo, resolveAbpVideo, uploadAbpVideo } from '../../utils/abpVideos';
import TrainingTaskMediaVideoPlayer from '../training/TrainingTaskMediaVideoPlayer';

const control = 'min-h-10 rounded-xl border border-white/10 bg-[#071327] px-3 py-2 text-sm text-white';
const button = 'min-h-10 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white disabled:opacity-40';

export function AbpPrivateVideo({ assetId, startSeconds = null }) {
  const [media, setMedia] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setMedia(null); setError('');
    resolveAbpVideo(supabase, assetId).then(value => { if (active) setMedia(value); }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [assetId]);
  const download = async () => {
    try {
      const { url } = await resolveAbpVideo(supabase, assetId, true);
      const anchor = document.createElement('a'); anchor.href = url; anchor.rel = 'noopener noreferrer'; anchor.click();
    } catch (failure) { setError(failure.message); }
  };
  return <div className="space-y-2">
    {error && <p role="alert" className="text-red-200 text-sm">{error}</p>}
    {!media && !error && <p className="text-slate-400 text-sm">Comprobando acceso…</p>}
    {media && <><video key={media.url} controls preload="metadata" className="aspect-video w-full rounded-xl bg-black" onLoadedMetadata={event => { if (startSeconds != null) event.currentTarget.currentTime = Math.min(startSeconds, event.currentTarget.duration || startSeconds); }}><source src={media.url} type={media.mime} /></video><button type="button" className={button} onClick={download}>Descargar vídeo</button></>}
  </div>;
}

export function AbpVideoAccessPage({ assetId, startSeconds, onSignOut }) {
  return <main className="min-h-screen bg-[#02070f] px-4 py-8 text-white"><div className="mx-auto max-w-3xl space-y-4 rounded-3xl border border-white/10 bg-[#071327] p-5"><header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-black">NEXO CLUB · Vídeo ABP</h1><a href={window.location.pathname} className={button}>Volver a NEXO CLUB</a><button type="button" className={button} onClick={onSignOut}>Cerrar sesión</button></header><AbpPrivateVideo assetId={assetId} startSeconds={startSeconds} /></div></main>;
}

export default function AbpVideoReferences({ references = [], onChange, clubId, onPending, onDiscard, onUploading, disabled = false, readOnly = false }) {
  const [form, setForm] = useState(null);
  const [moreOptions, setMoreOptions] = useState(false);
  const [opened, setOpened] = useState('');
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const uploadRef = useRef(null);
  const linkInputRef = useRef(null);
  useEffect(() => () => uploadRef.current?.abort(), []);
  const updateForm = patch => setForm(current => ({ ...current, ...patch }));
  const openForm = (values, editing = false) => { setMoreOptions(editing); setError(''); setForm(values); };
  const submit = async event => {
    event.preventDefault();
    setError('');
    try {
      let number = references.length + 1;
      while (references.some(row => row.title === `Vídeo ${number}`)) number++;
      const values = { ...form, title: form.title.trim() || (form.source === 'upload' && form.file ? form.file.name.slice(0, 200) : `Vídeo ${number}`) };
      let reference;
      if (form.source === 'upload' && !form.assetId) {
        // Validate metadata before reserving any storage object.
        normalizeAbpVideo({ ...values, assetId: crypto.randomUUID() });
        const aborter = new AbortController(); uploadRef.current = aborter;
        onUploading?.(true); setProgress(0);
        const assetId = await uploadAbpVideo(supabase, clubId, form.file, { signal: aborter.signal, onProgress: setProgress });
        onPending?.(assetId);
        reference = normalizeAbpVideo({ ...values, assetId });
      } else reference = normalizeAbpVideo(values);
      onChange(form.id ? references.map(row => row.id === form.id ? reference : row) : [...references, reference]);
      if (form.source === 'url' && !form.id && references.length < 99) {
        setForm({ source: 'url', title: '', description: '', url: '', startSeconds: '' });
        setMoreOptions(false);
        linkInputRef.current?.focus();
      } else setForm(null);
    } catch (failure) { setError(failure.message || 'No se pudo guardar la referencia.'); }
    finally { uploadRef.current = null; setProgress(null); onUploading?.(false); }
  };
  const remove = async reference => {
    if (!window.confirm(`¿Eliminar la referencia «${reference.title}»?`)) return;
    try { await onDiscard?.(reference.assetId); onChange(references.filter(row => row.id !== reference.id)); if (opened === reference.id) setOpened(''); if (form?.id === reference.id) setForm(null); }
    catch (failure) { setError(failure.message); }
  };
  const move = (index, step) => {
    const reordered = [...references];
    [reordered[index], reordered[index + step]] = [reordered[index + step], reordered[index]];
    onChange(reordered);
  };
  return <section className="space-y-3 rounded-2xl border border-white/10 bg-[#071327] p-4" aria-label="Vídeos de referencia">
    <header className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-black text-white">Vídeos de referencia <span className="text-slate-400 text-xs">({references.length})</span></h3>{!readOnly && <div className="flex flex-wrap gap-2"><button disabled={disabled || progress != null || references.length >= 100} type="button" className={button} onClick={() => openForm({ source: 'url', title: '', description: '', url: '', startSeconds: '' })}>+ Añadir enlace</button><button disabled={disabled || progress != null || references.length >= 100} type="button" className={button} onClick={() => openForm({ source: 'upload', title: '', description: '', startSeconds: '' })}>+ Subir vídeo</button></div>}</header>
    {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
    {!references.length && <p className="text-sm text-slate-400">Sin referencias audiovisuales.</p>}
    {references.map((reference,index) => <div key={reference.id} className="space-y-2 rounded-xl border border-white/10 p-3">
      <div className="flex flex-wrap items-center gap-3">
        {abpVideoThumbnail(reference) && <img loading="lazy" src={abpVideoThumbnail(reference)} referrerPolicy="no-referrer" alt="" className="h-12 w-20 rounded-lg object-cover" onError={event => { event.currentTarget.hidden = true; }} />}
        <div className="min-w-0 flex-1"><p className="break-words text-sm font-bold text-white">{reference.title}</p><p className="break-words text-xs text-slate-400">{reference.description}{reference.startSeconds != null ? ` · Inicio ${reference.startSeconds} s` : ''}</p></div>
        <button type="button" className={button} aria-expanded={opened === reference.id} onClick={() => setOpened(current => current === reference.id ? '' : reference.id)}>{opened === reference.id ? 'Cerrar vídeo' : 'Reproducir'}</button>
        {reference.source === 'url' && <a className={button} target="_blank" rel="noopener noreferrer" href={abpVideoLink(reference)}>Abrir enlace</a>}
        {!readOnly && <div className="flex flex-wrap gap-1"><button type="button" className={button} disabled={disabled || progress != null} onClick={() => openForm({ ...reference, startSeconds: reference.startSeconds ?? '' }, true)}>Editar</button><button type="button" aria-label={`Subir ${reference.title}`} className={button} disabled={disabled || progress != null || index === 0} onClick={() => move(index,-1)}>↑</button><button type="button" aria-label={`Bajar ${reference.title}`} className={button} disabled={disabled || progress != null || index === references.length-1} onClick={() => move(index,1)}>↓</button><button type="button" className={button} disabled={disabled || progress != null} onClick={() => remove(reference)}>Eliminar</button></div>}
      </div>
      {opened === reference.id && (reference.source === 'upload' ? <AbpPrivateVideo assetId={reference.assetId} startSeconds={reference.startSeconds} /> : <TrainingTaskMediaVideoPlayer key={abpVideoLink(reference)} url={abpVideoLink(reference)} title={reference.title} startSeconds={reference.startSeconds} />)}
    </div>)}
    {!readOnly && form && <form onSubmit={submit} className="grid gap-3 rounded-xl border border-white/10 p-3 sm:grid-cols-2">
      {form.source === 'url' && <label className="grid gap-1 text-xs text-slate-300 sm:col-span-2">Enlace HTTPS<input ref={linkInputRef} required type="url" maxLength={2048} className={control} value={form.url} onChange={event => updateForm({ url: event.target.value })} /></label>}
      {form.source === 'upload' && !form.assetId && <label className="grid gap-1 text-xs text-slate-300 sm:col-span-2">MP4 / WebM · Máximo 50 MB<input required type="file" accept="video/mp4,video/webm" disabled={progress != null} className={control} onChange={event => updateForm({ file: event.target.files[0] })} /></label>}
      <button type="button" className="text-left text-xs font-bold text-caudal-electric sm:col-span-2" aria-expanded={moreOptions} disabled={progress != null} onClick={() => setMoreOptions(value => !value)}>Más opciones</button>
      {moreOptions && <>
      <label className="grid gap-1 text-xs text-slate-300">Título opcional<input maxLength={200} disabled={progress != null} className={control} value={form.title} onChange={event => updateForm({ title: event.target.value })} /></label>
      <label className="grid gap-1 text-xs text-slate-300">Inicio (segundos)<input type="number" min="0" step="1" disabled={progress != null} className={control} value={form.startSeconds} onChange={event => updateForm({ startSeconds: event.target.value })} /></label>
      <label className="grid gap-1 text-xs text-slate-300 sm:col-span-2">Descripción opcional<textarea maxLength={2000} rows={2} disabled={progress != null} className={control} value={form.description} onChange={event => updateForm({ description: event.target.value })} /></label>
      </>}
      {progress != null && <div className="sm:col-span-2"><progress max="100" value={progress} className="w-full" aria-label="Progreso de subida" /> <span className="text-xs text-white">{progress}%</span></div>}
      <div className="flex gap-2 sm:col-span-2"><button disabled={disabled || progress != null} className="min-h-10 rounded-xl bg-caudal-electric px-4 text-xs font-black text-slate-950" type="submit">{form.id ? 'Aplicar cambios' : 'Añadir'}</button><button type="button" className={button} onClick={() => progress != null ? uploadRef.current?.abort() : setForm(null)}>{progress != null ? 'Cancelar subida' : 'Cancelar'}</button></div>
    </form>}
  </section>;
}
