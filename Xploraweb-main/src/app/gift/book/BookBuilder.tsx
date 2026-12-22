import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, ChevronRight, Download, Eye, EyeOff, Grid2x2, Square, RotateCcw } from 'lucide-react';
import '@fontsource/fraunces/latin-600.css';
import '@fontsource/fraunces/latin-400-italic.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import { getGiftApi } from '../giftApi';
import { GiftError, type BookView } from '../giftTypes';
import {
  allowedLayouts, buildBook, entryPhotos, LAYOUT_LABELS, orderedEntries, placements,
  type BookModel, type BookPhoto, type ImageEl, type Page,
} from './layout';
import { PageSvg } from './PageSvg';
import {
  DEFAULT_CROP, MIN_PAGES, PRESETS, sanitizeSpec, spineWidth, type BookDesign, type Crop, type LayoutId, type PrintSpec, type SpreadEdit,
} from './spec';
import { canvasMeasure } from './text';
import { getBlob } from './blob';
import './book.css';

// ------------------------------------------------------------------ model --

export function toModel(book: BookView, dims: Record<string, { w: number; h: number }>): BookModel {
  const [name, place] = book.title.split('•').map((s) => s.trim());
  return {
    title: name, place: place ?? '',
    entries: book.entries.map((e) => ({
      id: e.id, number: e.number, title: e.title, area: e.area, date: e.completed_on,
      memory: e.favorite_memory, discovery: e.favorite_discovery, notes: e.notes,
      photos: e.photo_uploads.map((p) => {
        const d = dims[p.path];
        return { id: p.path, w: p.w ?? d?.w ?? 1600, h: p.h ?? d?.h ?? 1200, original: p.original_path, ow: p.ow, oh: p.oh };
      }),
    })),
  };
}

export function measureImage(url: string): Promise<{ w: number; h: number } | null> {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
    i.onerror = () => res(null);
    i.src = url;
  });
}

type Unit = { key: string; pages: number[] };
const unitsFor = (n: number): Unit[] => {
  const u: Unit[] = [{ key: 'p1', pages: [1] }];
  for (let p = 2; p < n; p += 2) u.push({ key: `p${p}`, pages: [p, p + 1] });
  u.push({ key: `p${n}`, pages: [n] });
  return u;
};

const level = (dpi: number, spec: PrintSpec) => (dpi >= 200 ? 'ok' : dpi >= spec.minDpi ? 'warn' : 'low');

// ------------------------------------------------------------------ props --

interface Props {
  collectionId: string; book: BookView; design: BookDesign; urls: Record<string, string>;
  dims: Record<string, { w: number; h: number }>; readOnly: boolean; canSave: boolean; theme: BookView['theme'];
  /** Practice page only: sandboxed pages can't download files, so exports are built and reported instead. */
  practice?: boolean;
}

export function BookBuilder({ collectionId, book, design: initial, urls, dims, readOnly, canSave, theme, practice }: Props) {
  const [design, setDesign] = useState<BookDesign>(initial);
  const [fontsReady, setFontsReady] = useState(false);
  const [view, setView] = useState<'double' | 'single'>('double');
  const [guides, setGuides] = useState(true);
  const [sel, setSel] = useState<'cover' | number>('cover');
  const [pick, setPick] = useState<ImageEl | null>(null);
  const [tab, setTab] = useState<'page' | 'book' | 'print' | 'check'>('page');
  const [save, setSave] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveMsg, setSaveMsg] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportErr, setExportErr] = useState('');
  const [exportOk, setExportOk] = useState<Array<{ msg: string; name: string; blob: Blob }>>([]);
  const [ack, setAck] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    let alive = true;
    Promise.all(['600 20px Fraunces', 'italic 400 20px Fraunces', '400 20px Inter', '600 20px Inter'].map((f) => document.fonts.load(f)))
      .catch(() => undefined).finally(() => alive && setFontsReady(true));
    return () => { alive = false; };
  }, []);

  const measure = useMemo(() => canvasMeasure(), []);
  const model = useMemo(() => toModel(book, dims), [book, dims]);
  const photos = useMemo(() => new Map(model.entries.flatMap((e) => e.photos).map((p) => [p.id, p])), [model]);
  const built = useMemo(() => (fontsReady ? buildBook(model, design, measure) : null), [model, design, measure, fontsReady]);
  const spec = design.spec;

  // ---- autosave ----
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (readOnly || !canSave) return;
    setSave('saving');
    const t = setTimeout(async () => {
      try {
        const api = await getGiftApi();
        await api.saveBookDesign(collectionId, design);
        setSave('saved'); setSaveMsg('');
      } catch (e) {
        setSave('error');
        setSaveMsg(e instanceof GiftError && e.code === 'design_too_large' ? 'The book design is too large to save.' : 'Couldn’t save just now. We’ll try again at your next change.');
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [design, collectionId, readOnly, canSave]);

  const update = useCallback((fn: (d: BookDesign) => BookDesign) => { if (!readOnly) setDesign((d) => fn(d)); }, [readOnly]);
  const patchSpread = (id: string, patch: Partial<SpreadEdit>) => update((d) => ({ ...d, spreads: { ...d.spreads, [id]: { ...d.spreads[id], ...patch } } }));
  const setSpec = (patch: Partial<PrintSpec>) => update((d) => ({ ...d, spec: sanitizeSpec({ ...d.spec, ...patch }) }));

  const entries = useMemo(() => orderedEntries(model, design), [model, design]);
  const units = useMemo(() => unitsFor(spec.pages), [spec.pages]);
  const page = (n: number): Page | undefined => built?.pages[n - 1];
  const curPage = typeof sel === 'number' ? page(sel) : undefined;
  const curSpread = curPage?.spread ?? null;
  const curEntry = curSpread ? entries.find((e) => e.id === curSpread) ?? null : null;

  const unitOf = (n: number) => units.find((u) => u.pages.includes(n)) ?? units[0];
  const go = (dir: 1 | -1) => {
    setPick(null);
    if (sel === 'cover') { if (dir === 1) setSel(1); return; }
    if (view === 'single') { const n = sel + dir; if (n < 1) setSel('cover'); else if (n <= spec.pages) setSel(n); return; }
    const i = units.indexOf(unitOf(sel)) + dir;
    if (i < 0) setSel('cover'); else if (i < units.length) setSel(units[i].pages[0]);
  };
  const shown: Page[] = !built ? [] : sel === 'cover' ? [built.cover]
    : view === 'single' ? [page(sel)!] : unitOf(sel).pages.map((n) => page(n)!);

  const dpiRows = useMemo(() => (built ? placements([built.cover, ...built.pages], model) : []), [built, model]);
  const lowRows = dpiRows.filter((r) => level(r.dpi, spec) === 'low');
  const warnRows = dpiRows.filter((r) => level(r.dpi, spec) === 'warn');
  const textWarnings = built?.warnings ?? [];
  const coverWarnings = built?.cover.warnings ?? [];
  const blocked = textWarnings.length + coverWarnings.length > 0;
  const mustAck = lowRows.length > 0 && !ack;
  const canExport = !!built && !blocked && !mustAck && !exporting;

  const onPick = (el: ImageEl) => { setPick(el); setTab('page'); };

  // ---- export ----
  async function runExport(which: 'interior' | 'cover' | 'both') {
    if (!built) return;
    setExportErr(''); setExportOk([]); setExporting('Preparing…');
    try {
      const api = await getGiftApi();
      const [{ exportPdf }] = await Promise.all([import('./exportPdf')]);
      const targets = which === 'both' ? (['cover', 'interior'] as const) : [which];
      const used = new Set<string>();
      for (const p of [built.cover, ...built.pages]) for (const el of p.els) if (el.type === 'image') used.add(el.photoId);
      const need = [...used].map((id) => photos.get(id)).filter(Boolean) as BookPhoto[];
      const paths = need.flatMap((p) => [p.id, ...(p.original ? [p.original] : [])]);
      const signed = await api.photoUrls(paths);
      const loadPhoto = async (p: BookPhoto) => {
        const tryUrls = [p.original && signed[p.original], signed[p.id], urls[p.id]].filter(Boolean) as string[];
        for (const u of tryUrls) { try { return { blob: await getBlob(u) }; } catch { /* try the next */ } }
        throw new Error('A photo could not be downloaded. Please check your connection and try again.');
      };
      const slug = model.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'memory-book';
      for (const t of targets) {
        const pagesToDraw = t === 'cover' ? [built.cover] : built.pages;
        const bytes = await exportPdf({ pages: pagesToDraw, spec, photos, loadPhoto, onProgress: (d, n) => setExporting(`${t === 'cover' ? 'Cover' : 'Interior'}: page ${d} of ${n}…`) });
        const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
        if (practice) {
          const name = `${slug}-${t}-${spec.trimW}x${spec.trimH}in${t === 'interior' ? `-${spec.pages}pp` : ''}.pdf`;
          setExportOk((o) => [...o, { msg: `${t === 'cover' ? 'Cover' : 'Interior'} PDF built: ${pagesToDraw.length} page${pagesToDraw.length > 1 ? 's' : ''}, ${(blob.size / 1048576).toFixed(1)} MB.`, name, blob }]);
          continue;
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${slug}-${t}-${spec.trimW}x${spec.trimH}in${t === 'interior' ? `-${spec.pages}pp` : ''}.pdf`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      }
    } catch (e) {
      setExportErr(e instanceof Error ? e.message : 'The PDF could not be made.');
    } finally { setExporting(null); }
  }

  // ---- drag to reorder spreads ----
  const dragId = useRef<string | null>(null);
  const reorder = (from: string, to: string) => {
    if (from === to) return;
    update((d) => {
      const ids = orderedEntries(model, d).map((e) => e.id);
      ids.splice(ids.indexOf(from), 1); ids.splice(ids.indexOf(to), 0, from);
      return { ...d, order: ids };
    });
  };
  const moveSpread = (id: string, dir: -1 | 1) => {
    const ids = entries.map((e) => e.id); const i = ids.indexOf(id); const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    update((d) => { const o = [...ids]; [o[i], o[j]] = [o[j], o[i]]; return { ...d, order: o }; });
    // keep looking at the same spread after it moves
    setSel(4 + j * 2);
  };

  const saveLabel = readOnly ? 'Viewing only' : !canSave ? 'Not saved to your account' : save === 'saving' ? 'Saving…' : save === 'error' ? 'Not saved' : save === 'saved' ? 'All changes saved' : 'Saved';

  return (
    <div className={`gx gx-${theme} bk`}>
      <header className="bk-top">
        {practice
          ? <span className="bk-practice">Practice version · sample photos and text</span>
          : <Link className="gx-link" to={readOnly ? '/gift' : `/gift/${collectionId}`}><ArrowLeft size={16} aria-hidden="true" /> {readOnly ? 'Back' : 'Collection'}</Link>}
        <div className="bk-title">
          <strong>{model.title}</strong><span>Memory book · {spec.trimW} × {spec.trimH} in · {spec.pages} pages</span>
        </div>
        <span className={`bk-save is-${readOnly ? 'idle' : canSave ? save : 'error'}`} role="status">{saveLabel}</span>
      </header>
      {!readOnly && !canSave && <p className="bk-note" role="note">Your edits can’t be saved to your account yet, so they’ll be lost if you leave this page. You can still make and download the PDFs.</p>}
      {saveMsg && <p className="bk-note" role="alert">{saveMsg}</p>}

      <div className="bk-main">
        <section className="bk-stage" aria-label="Page preview">
          <div className="bk-bar">
            <div className="bk-seg" role="group" aria-label="View">
              <button type="button" className={view === 'single' ? 'on' : ''} onClick={() => setView('single')} aria-pressed={view === 'single'}><Square size={15} aria-hidden="true" /> Single page</button>
              <button type="button" className={view === 'double' ? 'on' : ''} onClick={() => setView('double')} aria-pressed={view === 'double'}><Grid2x2 size={15} aria-hidden="true" /> Two pages</button>
            </div>
            <label className="bk-check"><input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} /> Show guides</label>
          </div>
          <div className={`bk-canvas ${sel === 'cover' ? 'is-cover' : view === 'double' && shown.length === 2 ? 'is-double' : 'is-single'}`}>
            <button type="button" className="bk-nav" onClick={() => go(-1)} disabled={sel === 'cover'} aria-label="Previous"><ChevronLeft /></button>
            <div className="bk-sheet">
              {!built ? <p className="gx-muted">Setting the type…</p> : shown.map((p) => (
                <div key={p.id} className="bk-pagewrap" style={{ aspectRatio: `${p.w + 2 * spec.bleed} / ${p.h + 2 * spec.bleed}` }}>
                  <PageSvg page={p} spec={spec} photos={photos} urls={urls} guides={guides} selectedPhoto={pick?.photoId} onPick={readOnly ? undefined : onPick} />
                </div>
              ))}
            </div>
            <button type="button" className="bk-nav" onClick={() => go(1)} disabled={sel !== 'cover' && sel >= spec.pages} aria-label="Next"><ChevronRight /></button>
          </div>
          <p className="bk-caption">
            {sel === 'cover' ? 'Cover: back, spine and front as one flat sheet' : shown.map((p) => `Page ${p.no}`).join(' · ')}
            {guides && <span> · <i className="g-trim" />trim <i className="g-safe" />safe area <i className="g-bleed" />bleed</span>}
          </p>
          <div className="bk-strip" role="list" aria-label="All pages">
            <button type="button" className={`bk-thumb ${sel === 'cover' ? 'on' : ''}`} role="listitem" onClick={() => { setSel('cover'); setPick(null); }}>
              <span className="bk-thumbimgs">{built && <PageSvg page={built.cover} spec={spec} photos={photos} urls={urls} />}</span><em>Cover</em>
            </button>
            {units.map((u) => {
              const adv = page(u.pages[0])?.spread ?? page(u.pages[1])?.spread;
              const entry = adv ? entries.find((e) => e.id === adv) : null;
              const active = typeof sel === 'number' && u.pages.includes(sel);
              return (
                <button key={u.key} type="button" role="listitem" className={`bk-thumb ${active ? 'on' : ''}`}
                  draggable={!!entry && !readOnly}
                  onDragStart={() => { dragId.current = adv ?? null; }}
                  onDragOver={(e) => { if (entry && dragId.current) e.preventDefault(); }}
                  onDrop={(e) => { e.preventDefault(); if (adv && dragId.current) reorder(dragId.current, adv); dragId.current = null; }}
                  onClick={() => { setSel(u.pages[0]); setPick(null); }}>
                  <span className="bk-thumbimgs">{built && u.pages.map((n) => <PageSvg key={n} page={built.pages[n - 1]} spec={spec} photos={photos} urls={urls} />)}</span>
                  <em>{u.pages.length === 2 ? `${u.pages[0]}–${u.pages[1]}` : u.pages[0]}{entry ? ` · ${entry.title}` : ''}</em>
                </button>
              );
            })}
          </div>
          {!readOnly && <p className="bk-hint">Tip: drag an adventure’s thumbnail to move it, or use the arrows in the Page tab.</p>}
        </section>

        <aside className="bk-side">
          <div className="bk-tabs" role="tablist">
            {(['page', 'book', 'print', 'check'] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t === 'page' ? 'Page' : t === 'book' ? 'Book' : t === 'print' ? 'Print' : `Check${lowRows.length || blocked ? ' ⚠' : ''}`}
              </button>
            ))}
          </div>
          <div className="bk-panel" role="tabpanel">
            {tab === 'page' && (
              <PagePanel
                {...{ sel, curPage, curEntry, design, update, patchSpread, readOnly, photos, urls, pick, setPick, built, entries, moveSpread, setSel }}
              />
            )}
            {tab === 'book' && <BookPanel {...{ design, update, readOnly, model, photos, urls, setSel, setTab }} />}
            {tab === 'print' && <PrintPanel spec={spec} setSpec={setSpec} readOnly={readOnly} />}
            {tab === 'check' && (
              <div className="bk-check-panel">
                <h3>Before you print</h3>
                {textWarnings.concat(coverWarnings).length === 0 ? <p className="bk-ok">✓ All text fits its page.</p> : (
                  <ul className="bk-warn">{textWarnings.concat(coverWarnings).map((w, i) => <li key={i}>{w}</li>)}</ul>
                )}
                <p className={lowRows.length ? 'bk-bad' : warnRows.length ? 'bk-meh' : 'bk-ok'}>
                  {dpiRows.length === 0 ? 'No photos in the book yet.' : lowRows.length ? `${lowRows.length} photo placement(s) are below ${spec.minDpi} dpi and will print soft.` : warnRows.length ? `${warnRows.length} photo placement(s) are between ${spec.minDpi} and 200 dpi. They’ll print fine but not razor sharp.` : '✓ Every photo is at least 200 dpi.'}
                </p>
                {dpiRows.length > 0 && (
                  <table className="bk-table">
                    <thead><tr><th>Page</th><th>Photo</th><th>dpi</th></tr></thead>
                    <tbody>
                      {[...dpiRows].sort((a, b) => a.dpi - b.dpi).slice(0, 14).map((r, i) => (
                        <tr key={i} className={`is-${level(r.dpi, spec)}`}>
                          <td>{r.scope === 'cover' ? 'Cover' : r.page}</td>
                          <td><img src={urls[r.photoId]} alt="" /></td>
                          <td>{r.dpi}{level(r.dpi, spec) === 'low' ? ' · soft' : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="bk-small">Resolution is measured from the full-size original wherever one was kept (photos added after this update). Older photos only have the web-size copy.</p>
                {lowRows.length > 0 && <label className="bk-check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I understand some photos will print soft.</label>}
                <div className="bk-export">
                  <button type="button" className="gx-btn gx-btn-primary" disabled={!canExport} onClick={() => runExport('interior')}><Download size={16} aria-hidden="true" /> Interior PDF</button>
                  <button type="button" className="gx-btn gx-btn-primary" disabled={!canExport} onClick={() => runExport('cover')}><Download size={16} aria-hidden="true" /> Cover PDF</button>
                  <button type="button" className="gx-btn gx-btn-ghost" disabled={!canExport} onClick={() => runExport('both')}>Both</button>
                </div>
                {blocked && <p className="bk-bad">Fix the text above first. Exporting is paused so nothing is cut off in print.</p>}
                {exporting && <p className="bk-meh" role="status">{exporting}</p>}
                {exportErr && <p className="bk-bad" role="alert">{exportErr}</p>}
                {exportOk.map((m, i) => (
                  <p key={i} className="bk-ok" role="status">✓ {m.msg}{' '}
                    <button type="button" className="gx-link" onClick={async () => {
                      try {
                        const d = await (window as unknown as { claude?: { use?: (n: string) => Promise<{ save: (r: { filename: string; data: Blob }) => Promise<unknown> } | null> } }).claude?.use?.('downloads');
                        if (!d) { setExportErr('Saving files isn’t available in this view.'); return; }
                        await d.save({ filename: m.name, data: m.blob });
                      } catch { /* the viewer said no, or saving isn't available */ }
                    }}>Save this PDF</button>
                  </p>
                ))}
                <ul className="bk-small bk-list">
                  <li>The interior is one PDF with a page per sheet, {spec.pages} pages, {spec.bleed} in bleed on every side. The cover is a separate flat PDF: back + spine ({spineWidth(spec).toFixed(3)} in) + front{spec.coverWrap ? ' + case wrap' : ''}.</li>
                  <li>Fonts are embedded. Colours are RGB (no crop marks or ICC profile). Most photo-book printers convert RGB themselves, but check yours.</li>
                  <li>Spine width depends on your printer’s paper. Check their template, then set it in the Print tab.</li>
                </ul>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- small bits --

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="bk-field"><span>{label}</span>{children}</label>;
}

function Num({ label, value, step = 0.01, onCommit, disabled, suffix = 'in' }: { label: string; value: number | null; step?: number; onCommit: (v: number | null) => void; disabled?: boolean; suffix?: string }) {
  return (
    <Field label={`${label}${suffix ? ` (${suffix})` : ''}`}>
      <input className="gx-input" type="number" step={step} key={String(value)} defaultValue={value ?? ''} disabled={disabled}
        onBlur={(e) => { const t = e.currentTarget.value.trim(); onCommit(t === '' ? null : Number(t)); }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    </Field>
  );
}

function PhotoPicker({ photos, urls, value, onChange, allowAuto = true }: { photos: BookPhoto[]; urls: Record<string, string>; value?: string | null; onChange: (id: string | null) => void; allowAuto?: boolean }) {
  return (
    <div className="bk-picker" role="listbox">
      {allowAuto && <button type="button" className={!value ? 'on' : ''} onClick={() => onChange(null)} role="option" aria-selected={!value}>Auto</button>}
      {photos.map((p) => (
        <button key={p.id} type="button" className={value === p.id ? 'on' : ''} onClick={() => onChange(p.id)} role="option" aria-selected={value === p.id}>
          <img src={urls[p.id]} alt="" />
        </button>
      ))}
    </div>
  );
}

function CropEditor({ photo, url, crop, onChange, readOnly }: { photo: BookPhoto; url?: string; crop: Crop; onChange: (c: Crop) => void; readOnly: boolean }) {
  const setFocus = (e: RPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onChange({ ...crop, fx: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), fy: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
  };
  return (
    <div className="bk-crop">
      <div className="bk-focus" style={{ aspectRatio: `${photo.w} / ${photo.h}` }}
        onPointerDown={readOnly ? undefined : (e) => { e.currentTarget.setPointerCapture(e.pointerId); setFocus(e); }}
        onPointerMove={readOnly ? undefined : (e) => { if (e.buttons) setFocus(e); }}>
        {url && <img src={url} alt="" draggable={false} />}
        <span className="bk-dot" style={{ left: `${crop.fx * 100}%`, top: `${crop.fy * 100}%` }} />
      </div>
      <p className="bk-small">Tap the photo to choose what stays in view (focal point).</p>
      <label className="bk-field"><span>Zoom {crop.zoom.toFixed(1)}×</span>
        <input type="range" min={1} max={4} step={0.1} value={crop.zoom} disabled={readOnly} onChange={(e) => onChange({ ...crop, zoom: Number(e.target.value) })} />
      </label>
      <button type="button" className="gx-btn gx-btn-ghost" disabled={readOnly} onClick={() => onChange(DEFAULT_CROP)}><RotateCcw size={14} aria-hidden="true" /> Reset crop</button>
    </div>
  );
}

// ------------------------------------------------------------------ panels --

interface PageProps {
  sel: 'cover' | number; curPage?: Page; curEntry: ReturnType<typeof orderedEntries>[number] | null; design: BookDesign;
  update: (fn: (d: BookDesign) => BookDesign) => void; patchSpread: (id: string, p: Partial<SpreadEdit>) => void; readOnly: boolean;
  photos: Map<string, BookPhoto>; urls: Record<string, string>; pick: ImageEl | null; setPick: (e: ImageEl | null) => void;
  built: ReturnType<typeof buildBook> | null; entries: ReturnType<typeof orderedEntries>; moveSpread: (id: string, d: -1 | 1) => void;
  setSel: (s: 'cover' | number) => void;
}

function PagePanel(p: PageProps) {
  const { sel, curPage, curEntry, design, update, patchSpread, readOnly, photos, urls, pick, setPick, built } = p;
  const all = useMemo(() => [...photos.values()], [photos]);

  // Crop target for a picked image, wherever it lives.
  const cropOf = (el: ImageEl): Crop => {
    if (el.scope === 'cover') return design.cover.crop ?? DEFAULT_CROP;
    if (el.scope === 'pano') return design.pano.crop ?? DEFAULT_CROP;
    if (el.scope === 'collage') return design.collage.crops?.[el.photoId] ?? DEFAULT_CROP;
    return design.spreads[el.owner ?? '']?.crops?.[el.photoId] ?? DEFAULT_CROP;
  };
  const setCrop = (el: ImageEl, c: Crop) => {
    if (el.scope === 'cover') update((d) => ({ ...d, cover: { ...d.cover, crop: c } }));
    else if (el.scope === 'pano') update((d) => ({ ...d, pano: { ...d.pano, crop: c } }));
    else if (el.scope === 'collage') update((d) => ({ ...d, collage: { ...d.collage, crops: { ...d.collage.crops, [el.photoId]: c } } }));
    else if (el.owner) { const e = design.spreads[el.owner]; patchSpread(el.owner, { crops: { ...e?.crops, [el.photoId]: c } }); }
  };
  const cropBlock = pick && photos.get(pick.photoId) && (
    <div className="bk-sub">
      <h4>Crop this photo</h4>
      <CropEditor photo={photos.get(pick.photoId)!} url={urls[pick.photoId]} crop={cropOf(pick)} readOnly={readOnly} onChange={(c) => setCrop(pick, c)} />
      <button type="button" className="gx-link" onClick={() => setPick(null)}>Done</button>
    </div>
  );
  const hint = !readOnly && !pick && <p className="bk-small">Tip: tap any photo on the page to crop it.</p>;

  if (sel === 'cover') {
    return (
      <>
        <h3>Cover</h3>
        <Field label="Title"><input className="gx-input" disabled={readOnly} value={design.cover.title ?? ''} placeholder="Automatic" onChange={(e) => update((d) => ({ ...d, cover: { ...d.cover, title: e.target.value || undefined } }))} /></Field>
        <Field label="Subtitle"><input className="gx-input" disabled={readOnly} value={design.cover.subtitle ?? ''} placeholder="Postcards to future memories" onChange={(e) => update((d) => ({ ...d, cover: { ...d.cover, subtitle: e.target.value || undefined } }))} /></Field>
        <h4>Cover photo</h4>
        <PhotoPicker photos={all} urls={urls} value={design.cover.photoId} onChange={(id) => !readOnly && update((d) => ({ ...d, cover: { ...d.cover, photoId: id, crop: undefined } }))} />
        {cropBlock}{hint}
      </>
    );
  }
  if (curEntry && curPage) {
    const e = curEntry; const edit = design.spreads[e.id];
    const visible = entryPhotos(e, edit);
    const layout = (curPage.layout ?? 'text') as LayoutId;
    const idx = p.entries.findIndex((x) => x.id === e.id);
    const textField = (k: 'title' | 'memory' | 'discovery' | 'notes', label: string, rows: number) => (
      <Field label={label}>
        {k === 'title'
          ? <input className="gx-input" disabled={readOnly} value={edit?.title ?? e.title} onChange={(ev) => patchSpread(e.id, { title: ev.target.value })} />
          : <textarea className="gx-textarea" rows={rows} disabled={readOnly} value={edit?.[k] ?? (k === 'memory' ? e.memory : k === 'discovery' ? e.discovery : e.notes)} onChange={(ev) => patchSpread(e.id, { [k]: ev.target.value })} />}
      </Field>
    );
    return (
      <>
        <h3>No. {String(e.number).padStart(2, '0')} · {edit?.title ?? e.title}</h3>
        <p className="bk-small">Spread {idx + 1} of {p.entries.length} · pages {4 + idx * 2}–{5 + idx * 2}</p>
        {!readOnly && (
          <div className="bk-row">
            <button type="button" className="gx-btn gx-btn-ghost" disabled={idx === 0} onClick={() => p.moveSpread(e.id, -1)}><ArrowUp size={14} aria-hidden="true" /> Earlier</button>
            <button type="button" className="gx-btn gx-btn-ghost" disabled={idx === p.entries.length - 1} onClick={() => p.moveSpread(e.id, 1)}><ArrowDown size={14} aria-hidden="true" /> Later</button>
          </div>
        )}
        <h4>Layout</h4>
        <div className="bk-layouts">
          <button type="button" className={!edit?.layout ? 'on' : ''} disabled={readOnly} onClick={() => patchSpread(e.id, { layout: undefined })}>Auto{!edit?.layout ? ` · ${LAYOUT_LABELS[layout]}` : ''}</button>
          {allowedLayouts(visible.length).map((l) => (
            <button key={l} type="button" className={edit?.layout === l ? 'on' : ''} disabled={readOnly} onClick={() => patchSpread(e.id, { layout: l })}>{LAYOUT_LABELS[l]}</button>
          ))}
        </div>
        {curPage.warnings.map((w, i) => <p key={i} className="bk-bad">{w}</p>)}
        <h4>Text</h4>
        <p className="bk-small">Changes here only affect the book. Your saved journal stays exactly as you wrote it.</p>
        {textField('title', 'Title', 1)}{textField('memory', 'Favourite memory', 4)}{textField('discovery', 'Favourite discovery', 3)}{textField('notes', 'Notes', 3)}
        {!readOnly && edit && (edit.title != null || edit.memory != null || edit.discovery != null || edit.notes != null) && (
          <button type="button" className="gx-btn gx-btn-ghost" onClick={() => patchSpread(e.id, { title: undefined, memory: undefined, discovery: undefined, notes: undefined })}><RotateCcw size={14} aria-hidden="true" /> Restore my journal text</button>
        )}
        <h4>Photos ({e.photos.length})</h4>
        {e.photos.length === 0 && <p className="bk-small">No photos were added to this adventure.</p>}
        <ul className="bk-photos">
          {[...visible, ...e.photos.filter((ph) => !visible.includes(ph))].map((ph) => {
            const hidden = edit?.hidden?.includes(ph.id);
            const order = visible.map((v) => v.id);
            const i = order.indexOf(ph.id);
            const move = (d: -1 | 1) => { const o = [...order]; [o[i], o[i + d]] = [o[i + d], o[i]]; patchSpread(e.id, { photoOrder: o }); };
            return (
              <li key={ph.id} className={`${pick?.photoId === ph.id ? 'on' : ''} ${hidden ? 'is-hidden' : ''}`}>
                <button type="button" className="bk-pimg" onClick={() => { const el = curPage && built ? [...built.pages].flatMap((pg) => pg.els).find((x): x is ImageEl => x.type === 'image' && x.photoId === ph.id) : null; if (el) setPick(el); }}>
                  <img src={urls[ph.id]} alt="" />
                </button>
                {!readOnly && (
                  <span className="bk-pbtns">
                    <button type="button" aria-label="Move earlier" disabled={hidden || i <= 0} onClick={() => move(-1)}><ArrowLeft size={14} /></button>
                    <button type="button" aria-label="Move later" disabled={hidden || i < 0 || i >= order.length - 1} onClick={() => move(1)}><ArrowRight size={14} /></button>
                    <button type="button" aria-label={hidden ? 'Show in book' : 'Hide from book'} onClick={() => patchSpread(e.id, { hidden: hidden ? (edit?.hidden ?? []).filter((x) => x !== ph.id) : [...(edit?.hidden ?? []), ph.id] })}>{hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {cropBlock}{hint}
      </>
    );
  }
  if (curPage?.kind === 'panorama') {
    const wide = [...all].sort((a, b) => b.w / b.h - a.w / a.h);
    return (
      <>
        <h3>Panorama spread</h3>
        <p className="bk-small">One photo across two pages. Wide photos work best.</p>
        <PhotoPicker photos={wide} urls={urls} value={design.pano.photoId} onChange={(id) => !readOnly && update((d) => ({ ...d, pano: { ...d.pano, photoId: id, crop: undefined } }))} />
        <Field label="Caption"><input className="gx-input" disabled={readOnly} value={design.pano.caption ?? ''} placeholder="Automatic" onChange={(e) => update((d) => ({ ...d, pano: { ...d.pano, caption: e.target.value || undefined } }))} /></Field>
        {cropBlock}{hint}
      </>
    );
  }
  if (curPage?.kind === 'dedication' || curPage?.kind === 'closing') {
    const k = curPage.kind;
    return (
      <>
        <h3>{k === 'dedication' ? 'Dedication' : 'Closing page'}</h3>
        <Field label="Text"><textarea className="gx-textarea" rows={6} disabled={readOnly} value={(k === 'dedication' ? design.dedication : design.closing) ?? ''} placeholder="Automatic" onChange={(e) => update((d) => ({ ...d, [k]: e.target.value || undefined }))} /></Field>
        {curPage.warnings.map((w, i) => <p key={i} className="bk-bad">{w}</p>)}
        <p className="bk-small">Leave it empty to use the automatic wording.</p>
      </>
    );
  }
  if (curPage?.kind === 'title') return <><h3>Title page</h3><p className="bk-small">It uses the cover title and subtitle. Change them on the Cover (first thumbnail).</p></>;
  if (curPage?.kind === 'collage') return <>{<h3>Photo collage</h3>}<p className="bk-small">Photos that weren’t used in an adventure spread land here automatically, each in its own shape.</p>{hint}{cropBlock}</>;
  if (curPage?.kind === 'contents') return <><h3>Contents</h3><p className="bk-small">Built from your adventures and updated when you reorder them.</p></>;
  return <><h3>{curPage?.label ?? 'Page'}</h3><p className="bk-small">This page is set automatically.</p></>;
}

function BookPanel({ design, update, readOnly, model, photos, urls, setSel, setTab }: { design: BookDesign; update: (fn: (d: BookDesign) => BookDesign) => void; readOnly: boolean; model: BookModel; photos: Map<string, BookPhoto>; urls: Record<string, string>; setSel: (s: 'cover' | number) => void; setTab: (t: 'page') => void }) {
  void photos; void urls;
  const total = model.entries.reduce((n, e) => n + e.photos.length, 0);
  return (
    <>
      <h3>Your book</h3>
      <p>{model.entries.length} adventures · {total} photos</p>
      <button type="button" className="gx-btn gx-btn-ghost" onClick={() => { setSel('cover'); setTab('page'); }}>Edit the cover</button>
      <Field label="Dedication"><textarea className="gx-textarea" rows={5} disabled={readOnly} value={design.dedication ?? ''} placeholder="Automatic" onChange={(e) => update((d) => ({ ...d, dedication: e.target.value || undefined }))} /></Field>
      <Field label="Closing words"><textarea className="gx-textarea" rows={5} disabled={readOnly} value={design.closing ?? ''} placeholder="Automatic" onChange={(e) => update((d) => ({ ...d, closing: e.target.value || undefined }))} /></Field>
      <p className="bk-small">The book lays itself out from your saved memories. Everything here only changes the book, never your journal. Only the two of you can see this unless you chose to share your memories for the book.</p>
    </>
  );
}

function PrintPanel({ spec, setSpec, readOnly }: { spec: PrintSpec; setSpec: (p: Partial<PrintSpec>) => void; readOnly: boolean }) {
  const preset = PRESETS.find((p) => p.spec.trimW === spec.trimW && p.spec.trimH === spec.trimH && (p.spec.coverWrap ?? 0) === spec.coverWrap)?.id ?? 'custom';
  return (
    <>
      <h3>Printer settings</h3>
      <p className="bk-small">Defaults to a 10 × 10 in, 32-page book. Every printer publishes its own template, so match these to theirs.</p>
      <Field label="Starting point">
        <select className="gx-input" value={preset} disabled={readOnly} onChange={(e) => { const p = PRESETS.find((x) => x.id === e.target.value); if (p) setSpec(p.spec); }}>
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          {preset === 'custom' && <option value="custom">Custom size</option>}
        </select>
      </Field>
      <div className="bk-grid2">
        <Num label="Width" value={spec.trimW} disabled={readOnly} onCommit={(v) => v != null && setSpec({ trimW: v })} />
        <Num label="Height" value={spec.trimH} disabled={readOnly} onCommit={(v) => v != null && setSpec({ trimH: v })} />
        <Num label="Bleed" value={spec.bleed} step={0.005} disabled={readOnly} onCommit={(v) => v != null && setSpec({ bleed: v })} />
        <Num label="Safe margin" value={spec.safe} disabled={readOnly} onCommit={(v) => v != null && setSpec({ safe: v })} />
        <Num label="Binding gutter" value={spec.gutter} disabled={readOnly} onCommit={(v) => v != null && setSpec({ gutter: v })} />
        <Num label="Case wrap" value={spec.coverWrap} disabled={readOnly} onCommit={(v) => v != null && setSpec({ coverWrap: v })} />
        <Num label="Paper thickness" value={spec.caliper} step={0.001} disabled={readOnly} onCommit={(v) => v != null && setSpec({ caliper: v })} suffix="in / sheet" />
        <Num label="Spine override" value={spec.spine} disabled={readOnly} onCommit={(v) => setSpec({ spine: v })} />
        <Num label="Warn below" value={spec.minDpi} step={10} disabled={readOnly} onCommit={(v) => v != null && setSpec({ minDpi: v })} suffix="dpi" />
        <Num label="Export at" value={spec.targetDpi} step={50} disabled={readOnly} onCommit={(v) => v != null && setSpec({ targetDpi: v })} suffix="dpi" />
      </div>
      <Field label="Pages">
        <select className="gx-input" value={spec.pages} disabled={readOnly} onChange={(e) => setSpec({ pages: Number(e.target.value) })}>
          {Array.from({ length: (96 - MIN_PAGES) / 4 + 1 }, (_, i) => MIN_PAGES + i * 4).map((n) => <option key={n} value={n}>{n} pages{n === 32 ? ' (default)' : ''}</option>)}
        </select>
      </Field>
      <Field label="Paper">
        <select className="gx-input" value={spec.paper} disabled={readOnly} onChange={(e) => setSpec({ paper: e.target.value as PrintSpec['paper'] })}>
          <option value="off-white">Off-white</option><option value="white">White</option>
        </select>
      </Field>
      <p className="bk-small">Spine: {spineWidth(spec).toFixed(3)} in. Flat cover: {(2 * spec.coverWrap + 2 * spec.trimW + spineWidth(spec)).toFixed(3)} × {(spec.trimH + 2 * spec.coverWrap).toFixed(3)} in (before bleed).</p>
    </>
  );
}
