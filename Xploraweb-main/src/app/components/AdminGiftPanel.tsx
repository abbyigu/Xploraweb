import { useCallback, useEffect, useState } from 'react';
import { Download, Gift, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';

// Christmas 2026 gift — memory-book view for the admin. A couple's journal and
// photos appear here ONLY while they have the "share with Ariel" switch on
// (enforced in the database; see supabase/gift/005_gift_share.sql).

const PHOTO_BUCKET = 'gift-photos';

interface SharedCollection { id: string; title: string; theme: string; shared_at: string; completed_count: number }
interface Photo { path: string; added_at: string }
interface Entry {
  number: number; adventure_id: string; title: string; area: string;
  completed: boolean; completed_on: string | null;
  favorite_memory: string; favorite_discovery: string; notes: string; photo_uploads: Photo[];
}
interface Detail { collection: { id: string; title: string; shared_at: string }; entries: Entry[] }

const fmt = (d: string | null) => (d ? new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '');

function toMarkdown(d: Detail) {
  const lines = [`# ${d.collection.title}`, ''];
  for (const e of d.entries) {
    lines.push(`## ${e.number}. ${e.title}`, `${e.area}${e.completed_on ? ` · ${fmt(e.completed_on)}` : ''}${e.completed ? '' : ' (draft)'}`, '');
    if (e.favorite_memory) lines.push('**Favourite memory**', e.favorite_memory, '');
    if (e.favorite_discovery) lines.push('**Favourite discovery**', e.favorite_discovery, '');
    if (e.notes) lines.push('**Notes**', e.notes, '');
    if (e.photo_uploads.length) lines.push(`Photos: ${e.photo_uploads.length}`, '');
  }
  return lines.join('\n');
}

export function AdminGiftPanel() {
  const [list, setList] = useState<SharedCollection[] | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    setError('');
    const { data, error: e } = await supabase.rpc('gift_admin_shared_list');
    if (e) { setError('Couldn’t load the gift collections. Has 005_gift_share.sql been run in Supabase?'); setList([]); return; }
    setList((data ?? []) as SharedCollection[]);
  }, []);

  useEffect(() => { void loadList(); }, [loadList]);

  async function open(id: string) {
    setBusy(true); setError(''); setDetail(null); setUrls({});
    const { data, error: e } = await supabase.rpc('gift_admin_shared_collection', { p_collection: id });
    if (e) { setError('That couple isn’t sharing right now.'); setBusy(false); void loadList(); return; }
    const d = data as Detail;
    setDetail(d);
    const paths = d.entries.flatMap((x) => x.photo_uploads.map((p) => p.path));
    if (paths.length) {
      const { data: signed } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 60 * 60);
      const map: Record<string, string> = {};
      for (const row of signed ?? []) if (row.path && row.signedUrl) map[row.path] = row.signedUrl;
      setUrls(map);
    }
    setBusy(false);
  }

  async function downloadPhoto(path: string, name: string) {
    const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 60, { download: name });
    if (data?.signedUrl) window.location.href = data.signedUrl;
  }

  function downloadText() {
    if (!detail) return;
    const blob = new Blob([toMarkdown(detail)], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${detail.collection.title.replace(/[^\p{L}\p{N}]+/gu, '-')}-memories.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2"><Gift className="w-4 h-4" /> Gift memory books</h2>
          <p className="text-sm text-muted-foreground mt-1">
            You only see a couple’s journal and photos while they have “Share your memories with Ariel” switched on.
            If they switch it off, it disappears here straight away. Please keep what you read here private.
          </p>
        </div>
        <button onClick={() => { setDetail(null); void loadList(); }} className="shrink-0 px-3 py-2 rounded-lg border text-sm flex items-center gap-2 hover:bg-muted">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {list === null && <p className="text-sm text-muted-foreground">Loading…</p>}
      {list && list.length === 0 && !error && (
        <p className="text-sm text-muted-foreground border rounded-lg p-4">No couple has shared their memories yet.</p>
      )}

      {list && list.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {list.map((c) => (
            <button key={c.id} onClick={() => void open(c.id)}
              className={`px-4 py-2 rounded-lg border text-sm text-left ${detail?.collection.id === c.id ? 'bg-card shadow-sm border-foreground/30' : 'hover:bg-muted'}`}>
              <span className="font-medium">{c.title}</span>
              <span className="block text-xs text-muted-foreground">{c.completed_count} of 12 remembered · shared {fmt(c.shared_at.slice(0, 10))}</span>
            </button>
          ))}
        </div>
      )}

      {busy && <p className="text-sm text-muted-foreground">Opening…</p>}

      {detail && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">{detail.collection.title}</h3>
            <a href={`/gift/${detail.collection.id}/book?as=admin`} target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-lg border text-sm flex items-center gap-2 hover:bg-muted">
              Open the book designer
            </a>
            <button onClick={downloadText} className="px-3 py-2 rounded-lg border text-sm flex items-center gap-2 hover:bg-muted">
              <Download className="w-3.5 h-3.5" /> Download the text
            </button>
          </div>
          {detail.entries.length === 0 && <p className="text-sm text-muted-foreground">They haven’t saved any memories yet.</p>}
          {detail.entries.map((e) => (
            <article key={e.adventure_id} className="border rounded-xl p-4 bg-card space-y-3">
              <header>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">No. {e.number} · {e.area}{e.completed ? '' : ' · draft'}</p>
                <h4 className="font-semibold">{e.title}</h4>
                {e.completed_on && <p className="text-xs text-muted-foreground">{fmt(e.completed_on)}</p>}
              </header>
              {e.favorite_memory && <div><p className="text-xs font-medium text-muted-foreground">Favourite memory</p><p className="text-sm whitespace-pre-wrap">{e.favorite_memory}</p></div>}
              {e.favorite_discovery && <div><p className="text-xs font-medium text-muted-foreground">Favourite discovery</p><p className="text-sm whitespace-pre-wrap">{e.favorite_discovery}</p></div>}
              {e.notes && <div><p className="text-xs font-medium text-muted-foreground">Notes</p><p className="text-sm whitespace-pre-wrap">{e.notes}</p></div>}
              {e.photo_uploads.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {e.photo_uploads.map((p, i) => (
                    <div key={p.path} className="relative">
                      {urls[p.path] ? <img src={urls[p.path]} alt={`${e.title}, photo ${i + 1}`} className="w-full aspect-square object-cover rounded-lg" /> : <div className="w-full aspect-square rounded-lg bg-muted" />}
                      <button onClick={() => void downloadPhoto(p.path, `${String(e.number).padStart(2, '0')}-${i + 1}.jpg`)}
                        className="absolute bottom-1 right-1 p-1.5 rounded-md bg-black/60 text-white" aria-label={`Download photo ${i + 1}`}>
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
