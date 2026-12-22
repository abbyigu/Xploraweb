import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ImagePlus, X } from 'lucide-react';
import { MAX_PHOTOS, getGiftApi, preparePhoto } from './giftApi';
import type { JournalEntry, PhotoRef, RevealResult } from './giftTypes';
import { GiftShell } from './GiftShell';
import { MemberGate, useMemberData } from './GiftCollectionScreens';

interface Loaded { adv: RevealResult; entry: JournalEntry; urls: Record<string, string> }

const today = () => new Date().toLocaleDateString('en-CA');

/** /gift/:collectionId/journal/:adventureId — shared memory journal entry. */
export function GiftJournalScreen() {
  const { collectionId = '', adventureId = '' } = useParams();
  const [state] = useMemberData<Loaded>(async (api) => {
    const adv = await api.adventure(collectionId, adventureId);
    const existing = await api.getJournal(collectionId, adventureId);
    const entry: JournalEntry = existing ?? {
      collection_id: collectionId, adventure_id: adventureId, completed_on: null,
      favorite_memory: '', favorite_discovery: '', notes: '', completed: false, photo_uploads: [],
    };
    const urls = await api.photoUrls(entry.photo_uploads.map((p) => p.path)).catch(() => ({}));
    return { adv, entry, urls };
  }, [collectionId, adventureId]);

  return (
    <MemberGate state={state}>
      {(d) => (
        <GiftShell theme={d.adv.collection.theme} title={`Memories · ${d.adv.adventure.title}`}>
          <JournalForm {...d} />
        </GiftShell>
      )}
    </MemberGate>
  );
}

function JournalForm({ adv, entry: initial, urls: initialUrls }: Loaded) {
  const navigate = useNavigate();
  const a = adv.adventure;
  const cid = adv.collection.id;
  const [entry, setEntry] = useState<JournalEntry>(initial);
  const [urls, setUrls] = useState(initialUrls);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof JournalEntry>(k: K, v: JournalEntry[K]) => { setEntry((e) => ({ ...e, [k]: v })); setDirty(true); };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function persist(next: JournalEntry) {
    const api = await getGiftApi();
    await api.saveJournal(next);
    setDirty(false);
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const room = MAX_PHOTOS - entry.photo_uploads.length;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > list.length) setMsg({ kind: 'error', text: `You can keep up to ${MAX_PHOTOS} photos per adventure.` });
    const api = await getGiftApi();
    const added: PhotoRef[] = [];
    const failures: string[] = [];
    setUploading(list.length);
    for (const f of list) {
      try {
        const prepared = await preparePhoto(f);
        const ref = await api.uploadPhoto(cid, a.id, prepared);
        added.push(ref);
        setUrls((u) => ({ ...u, [ref.path]: URL.createObjectURL(prepared.blob) }));
      } catch (err) {
        failures.push(`${f.name}: ${err instanceof Error ? err.message : 'upload failed'}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (fileRef.current) fileRef.current.value = '';
    if (added.length) {
      const next = { ...entry, photo_uploads: [...entry.photo_uploads, ...added] };
      setEntry(next);
      try { await persist(next); } catch { setMsg({ kind: 'error', text: 'Photos uploaded, but saving the entry failed. Tap “Save draft” to retry.' }); setDirty(true); return; }
    }
    setMsg(failures.length
      ? { kind: 'error', text: `Some photos couldn’t be added — ${failures.join('; ')}` }
      : added.length ? { kind: 'ok', text: `${added.length} photo${added.length > 1 ? 's' : ''} added.` } : null);
  }

  async function removePhoto(p: PhotoRef) {
    if (!window.confirm('Remove this photo from your journal?')) return;
    const next = { ...entry, photo_uploads: entry.photo_uploads.filter((x) => x.path !== p.path) };
    try {
      await persist(next);
      setEntry(next);
      (await getGiftApi()).removePhoto(p.path, p.original_path ?? '').catch(() => { /* orphan file is harmless and private */ });
    } catch {
      setMsg({ kind: 'error', text: 'Couldn’t remove that photo. Please try again.' });
    }
  }

  async function save(markComplete?: boolean) {
    setMsg(null);
    const next = { ...entry };
    if (markComplete) {
      if (!next.favorite_memory.trim()) { setMsg({ kind: 'error', text: 'Add your favourite memory before marking this adventure complete.' }); return; }
      next.completed = true;
      next.completed_on = next.completed_on || today();
    }
    setSaving(true);
    try {
      await persist(next);
      setEntry(next);
      if (markComplete) { navigate(`/gift/${cid}`, { replace: false }); return; }
      setMsg({ kind: 'ok', text: 'Saved.' });
    } catch {
      setMsg({ kind: 'error', text: 'Saving didn’t work — your words are still here. Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="gx-wrap">
      <div className="gx-topbar">
        <Link className="gx-link" to={`/gift/${cid}/a/${a.id}`}>← {a.title}</Link>
        <Link className="gx-link" to={`/gift/${cid}`}>Collection</Link>
      </div>
      <header style={{ textAlign: 'center', marginBottom: '1.2rem' }}>
        <p className="gx-eyebrow" style={{ margin: 0 }}>Memory journal · No. {a.number}</p>
        <h1 className="gx-script" style={{ fontSize: 'clamp(2.5rem, 11vw, 3.4rem)', margin: '.2rem 0' }}>{a.title}</h1>
        <p className="gx-muted" style={{ margin: 0, fontStyle: 'italic' }}>{a.memory_prompt}</p>
      </header>

      <form className="gx-card" onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <label className="gx-field"><span>Date of your adventure</span>
          <input className="gx-input" type="date" value={entry.completed_on ?? ''} max={today()}
            onChange={(e) => set('completed_on', e.target.value || null)} />
        </label>

        <fieldset style={{ border: 0, padding: 0, margin: '0 0 1.1rem' }}>
          <legend style={{ fontWeight: 700, marginBottom: '.4rem' }}>Photos <span className="gx-muted" style={{ fontWeight: 400 }}>({entry.photo_uploads.length}/{MAX_PHOTOS})</span></legend>
          <div className="gx-photos">
            {entry.photo_uploads.map((p, i) => (
              <div className="gx-photo" key={p.path}>
                {urls[p.path] ? <img src={urls[p.path]} alt={`Photo ${i + 1} from ${a.title}`} /> : null}
                <button type="button" onClick={() => removePhoto(p)} aria-label={`Remove photo ${i + 1}`}><X size={18} /></button>
              </div>
            ))}
            {entry.photo_uploads.length < MAX_PHOTOS && (
              <label className="gx-photo-add">
                <span><ImagePlus size={26} aria-hidden="true" style={{ display: 'block', margin: '0 auto .3rem' }} />
                  {uploading > 0 ? `Adding ${uploading}…` : 'Add photos'}</span>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="sr-only"
                  disabled={uploading > 0} onChange={(e) => onFiles(e.target.files)} />
              </label>
            )}
          </div>
          <small className="gx-muted" style={{ display: 'block', marginTop: '.4rem', fontSize: '.9rem' }}>Private to the two of you, unless you choose to share your memories for the book. Photos are resized before upload.</small>
        </fieldset>

        <label className="gx-field"><span>Favourite memory</span>
          <textarea className="gx-textarea" value={entry.favorite_memory} maxLength={4000} onChange={(e) => set('favorite_memory', e.target.value)} />
        </label>
        <label className="gx-field"><span>Favourite discovery</span>
          <textarea className="gx-textarea" value={entry.favorite_discovery} maxLength={4000} onChange={(e) => set('favorite_discovery', e.target.value)} />
        </label>
        <label className="gx-field"><span>Notes <span className="gx-muted" style={{ fontWeight: 400 }}>(optional)</span></span>
          <textarea className="gx-textarea" value={entry.notes} maxLength={8000} onChange={(e) => set('notes', e.target.value)} />
        </label>

        {entry.completed && (
          <label className="gx-check" style={{ marginBottom: '1rem' }}>
            <input type="checkbox" checked={entry.completed} onChange={(e) => set('completed', e.target.checked)} />
            Adventure completed
          </label>
        )}

        <div aria-live="polite" style={{ minHeight: '1.6rem' }}>
          {msg && <p className={msg.kind === 'ok' ? 'gx-ok' : 'gx-error'} style={{ margin: '0 0 .8rem' }}>{msg.text}</p>}
        </div>

        <div className="gx-actions" style={{ marginTop: 0 }}>
          <button type="submit" className="gx-btn gx-btn-ghost" disabled={saving || uploading > 0}>{saving ? 'Saving…' : 'Save draft'}</button>
          {!entry.completed && (
            <button type="button" className="gx-btn gx-btn-primary" disabled={saving || uploading > 0} onClick={() => save(true)}>
              Save &amp; mark complete
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
