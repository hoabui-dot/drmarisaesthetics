import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Modal, Typography } from '@strapi/design-system';
import { File as FileIcon, Upload } from '@strapi/icons';
import { useFetchClient, useForm } from '@strapi/strapi/admin';
import { unstable_useContentManagerContext as useContentManagerContext } from '@strapi/content-manager/strapi-admin';
import { useNavigate, useLocation } from 'react-router-dom';
import { useIntl } from 'react-intl';
import { installWordTableClipboardBridge } from './clipboard';
import docxImporterStyles from './docx-importer.css?inline';

const BLOG = 'api::blog.blog';
const SERVICE = 'api::service.service';
type Media = { url: string; alternativeText?: string | null; width?: number; height?: number };
type Block = { type: string; text?: string; level?: number; children?: Block[]; image?: Media };
type Asset = { hash: string; name: string; mime: string; data: string };
type PreparedImageFolder = { folderId: number; folderName: string };
type Preview = {
  blocks: Block[];
  images?: Asset[];
  summary: { warnings: string[]; blockTypes: Record<string, number> };
};
type ProgressState = { value: number; label: string };
const textOf = (node: Block): string =>
  node.text ?? node.children?.map(textOf).join(node.type === 'list' ? ' • ' : '') ?? '';
const imageKey = (block: Block) => block.image?.url.split('/').pop();
const useLabel = () => {
  const { locale } = useIntl();
  return (en: string, vi: string) => (locale.startsWith('vi') ? vi : en);
};

function ImportDialog({
  existing,
  close,
  apply,
}: {
  existing: boolean;
  close: () => void;
  apply: (blocks: Block[], append: boolean) => void;
}) {
  const t = useLabel();
  const client = useFetchClient();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<Preview>();
  const [append, setAppend] = useState(existing);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<ProgressState>();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState<string[]>([]);
  const uploaded = useRef(new Map<string, Media>());
  const importFolder = useRef<PreparedImageFolder | null>(null);
  const cancelled = useRef(false);
  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);
  useLayoutEffect(() => {
    const style = document.createElement('style');
    style.dataset.docxImporter = 'true';
    style.textContent = docxImporterStyles;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);
  const choose = (f?: File) => {
    if (!f) return;
    setFile(f);
    setPreview(undefined);
    setError('');
    setFailed([]);
    setProgress(undefined);
    uploaded.current.clear();
    importFolder.current = null;
  };
  const parse = async () => {
    if (!file) return;
    setError('');
    setBusy(t('Reading document…', 'Đang đọc tài liệu…'));
    setProgress({ value: 0, label: t('Reading DOCX structure', 'Đang đọc cấu trúc DOCX') });
    try {
      const data = new FormData();
      data.append('file', file);
      const response = await client.post<{ data: Preview }>('/docx-importer/preview', data);
      if (!response.data.data.blocks.length) throw new Error();
      setPreview(response.data.data);
      setProgress(undefined);
    } catch {
      setError(
        t(
          'Cannot read content. Check the document and permissions.',
          'Không đọc được nội dung. Kiểm tra tài liệu và quyền nhập.',
        ),
      );
    } finally {
      setBusy('');
      setProgress(undefined);
    }
  };
  const commit = async (skip = false) => {
    if (!preview) return;
    const images = preview.images || [];
    const missing: string[] = [];
    let completed = images.filter((image) => uploaded.current.has(image.hash)).length;
    if (images.length && !importFolder.current) {
      setBusy(t('Preparing image folder', 'Đang chuẩn bị thư mục ảnh'));
      setProgress({ value: 0, label: t('Preparing the blog image folder', 'Đang chuẩn bị thư mục ảnh blog') });
      try {
        const response = await client.post<{ data: PreparedImageFolder }>('/docx-importer/prepare-image-folder', {
          fileName: file?.name || '',
        });
        if (!Number.isInteger(response.data.data?.folderId)) throw new Error('Missing prepared folder ID');
        importFolder.current = response.data.data;
      } catch {
        setBusy('');
        setProgress(undefined);
        setError(t('Could not prepare the image folder. No images were uploaded.', 'Không thể tạo thư mục ảnh. Chưa có ảnh nào được tải lên.'));
        return;
      }
      setBusy('');
    }
    const folderId = importFolder.current?.folderId;
    setProgress({
      value: images.length ? Math.round((completed / images.length) * 95) : 95,
      label: t('Preparing content', 'Đang chuẩn bị nội dung'),
    });
    for (const [index, image] of images.entries()) {
      if (cancelled.current) return;
      if (skip || uploaded.current.has(image.hash)) continue;
      setBusy(t('Uploading images', 'Đang tải ảnh'));
      setProgress({
        value: images.length ? Math.round((completed / images.length) * 95) : 95,
        label: t('Uploading image ', 'Đang tải ảnh ') + (index + 1) + '/' + images.length,
      });
      try {
        const data = new FormData();
        const bytes = Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0));
        data.append('files', new Blob([bytes], { type: image.mime }), image.name);
        const alt = preview.blocks.find((b) => imageKey(b) === image.hash)?.image?.alternativeText;
        data.append('fileInfo', JSON.stringify({ name: image.name, alternativeText: alt || null, folder: folderId ?? null }));
        const response = await client.post<Media[]>('/upload', data);
        const { url, width, height } = response.data[0];
        if (!url) throw new Error();
        uploaded.current.set(image.hash, { url, width, height });
      } catch {
        missing.push(String(index + 1));
      }
      completed += 1;
      setProgress({
        value: images.length ? Math.min(95, Math.round((completed / images.length) * 95)) : 95,
        label: t('Uploading image ', 'Đang tải ảnh ') + (index + 1) + '/' + images.length,
      });
    }
    if (cancelled.current) return;
    setBusy('');
    setFailed(missing);
    if (missing.length) {
      setProgress({ value: 95, label: t('Some images need attention', 'Một số ảnh cần được xử lý') });
      return;
    }
    const blocks: Block[] = [];
    for (const block of preview.blocks) {
      if (block.type !== 'image') {
        blocks.push(block);
        continue;
      }
      const media = uploaded.current.get(imageKey(block) || '');
      if (media) blocks.push({ ...block, image: { ...block.image, ...media } });
      else if (block.image?.alternativeText)
        blocks.push({ type: 'paragraph', children: [{ type: 'text', text: block.image.alternativeText }] });
    }
    if (blocks.length) {
      setProgress({ value: 100, label: t('Import complete', 'Nhập nội dung hoàn tất') });
      apply(blocks, append);
    } else setError(t('No usable content', 'Không có nội dung khả dụng'));
  };
  return (
    <>
      <Modal.Body>
        <div className="docx-importer">
          {!preview ? (
            <>
              <label
                className={
                  'docx-importer__dropzone' + (dragging ? ' is-dragging' : '') + (busy ? ' is-busy' : '')
                }
                onDragEnter={(e) => {
                  e.preventDefault();
                  if (!busy) setDragging(true);
                }}
                onDragOver={(e) => e.preventDefault()}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  if (!busy) choose(e.dataTransfer.files[0]);
                }}
              >
                <span className="docx-importer__icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" fill="none">
                    <path
                      d="M24 31V8m0 0-8 8m8-8 8 8M9 28v11h30V28"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M16 39v-7h16v7"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="docx-importer__drop-title">
                  {file?.name || t('Drop your DOCX file here', 'Kéo thả file DOCX vào đây')}
                </span>
                <span className="docx-importer__drop-copy">
                  {file
                    ? t('DOCX document selected', 'Đã chọn tài liệu DOCX')
                    : t('or choose a file from your device', 'hoặc chọn file từ thiết bị')}
                </span>
                <input
                  aria-label="DOCX file"
                  disabled={!!busy}
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => {
                    choose(e.target.files?.[0]);
                    e.currentTarget.value = '';
                  }}
                />
                <span className="docx-importer__choose">
                  <Upload aria-hidden="true" />
                  {t('Choose file', 'Chọn file')}
                </span>
                <span className="docx-importer__hint">DOCX · {t('Maximum 10 MB', 'Tối đa 10 MB')}</span>
              </label>
              {file && (
                <div className="docx-importer__file-row">
                  <FileIcon aria-hidden="true" />
                  <span title={file.name}>{file.name}</span>
                  <span>{(file.size / 1024 / 1024).toFixed(2)} MB</span>
                </div>
              )}
            </>
          ) : (
            <>
              <Typography variant="epsilon" className="docx-importer__summary-title">
                {file?.name} · {preview.blocks.length} blocks
              </Typography>
              <Typography>
                {Object.entries(preview.summary.blockTypes)
                  .map(([key, count]) => count + ' ' + key)
                  .join(' · ')}
              </Typography>
              {preview.summary.warnings.map((warning, i) => (
                <Typography key={i} textColor="warning600">
                  ⚠ {warning}
                </Typography>
              ))}
              <div className="docx-importer__preview">
                {preview.blocks.map((block, i) => {
                  const img = preview.images?.find((asset) => asset.hash === imageKey(block));
                  return img ? (
                    <img
                      key={i}
                      alt={block.image?.alternativeText || ''}
                      loading="lazy"
                      className="docx-importer__preview-image"
                      src={'data:' + img.mime + ';base64,' + img.data}
                    />
                  ) : (
                    <p
                      key={i}
                      className={
                        block.level ? 'docx-importer__preview-heading' : 'docx-importer__preview-paragraph'
                      }
                    >
                      {block.level && 'H' + block.level + ' · '}
                      {textOf(block)}
                    </p>
                  );
                })}
              </div>
              {existing && (
                <fieldset disabled={!!busy} className="docx-importer__mode">
                  <label>
                    <input type="radio" checked={append} onChange={() => setAppend(true)} />{' '}
                    {t('Append', 'Nối vào cuối nội dung')}
                  </label>
                  <label>
                    <input type="radio" checked={!append} onChange={() => setAppend(false)} />{' '}
                    {t('Replace existing content', 'Thay thế toàn bộ nội dung đang có')}
                  </label>
                </fieldset>
              )}
              {!!failed.length && (
                <div role="alert">
                  {t('Failed images ', 'Ảnh lỗi ')}
                  {failed.join(', ')}
                  <Button type="button" disabled={!!busy} variant="tertiary" onClick={() => commit(true)}>
                    {t('Continue without failed images', 'Tiếp tục và bỏ qua ảnh lỗi')}
                  </Button>
                </div>
              )}
            </>
          )}
          {progress && (
            <div className="docx-importer__progress" role="status" aria-live="polite">
              <div className="docx-importer__progress-head">
                <span>{progress.label || busy}</span>
                <strong>{progress.value}%</strong>
              </div>
              <div
                className="docx-importer__progress-track"
                role="progressbar"
                aria-label={t('Import progress', 'Tiến trình nhập')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress.value}
              >
                <span style={{ width: progress.value + '%' }} />
              </div>
            </div>
          )}
          {error && (
            <div className="docx-importer__error" role="alert">
              {error}
            </div>
          )}
        </div>
      </Modal.Body>
      <Modal.Footer>
        <Button type="button" variant="tertiary" onClick={close}>
          {t('Cancel', 'Hủy')}
        </Button>
        <Button
          type="button"
          loading={!!busy}
          disabled={!!busy || (!preview && !file)}
          onClick={() => (preview ? commit() : parse())}
        >
          {!preview
            ? t('Preview', 'Xem trước')
            : failed.length
              ? t('Retry', 'Thử lại')
              : existing && !append
                ? t('Confirm replacement', 'Xác nhận thay thế')
                : t('Apply', 'Áp dụng')}
        </Button>
      </Modal.Footer>
    </>
  );
}

function ImportButton({
  existing = false,
  apply,
}: {
  existing?: boolean;
  apply: (blocks: Block[], append: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = useLabel()('Import DOCX', 'Nhập DOCX');
  return (
    <>
      <Button type="button" startIcon={<FileIcon />} variant="secondary" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Modal.Root open={open} onOpenChange={setOpen}>
        <Modal.Content>
          <Modal.Header>
            <Modal.Title>{label}</Modal.Title>
          </Modal.Header>
          {open && (
            <ImportDialog
              existing={existing}
              close={() => setOpen(false)}
              apply={(blocks, append) => {
                apply(blocks, append);
                setOpen(false);
              }}
            />
          )}
        </Modal.Content>
      </Modal.Root>
    </>
  );
}

function ListAction() {
  const { model } = useContentManagerContext();
  const navigate = useNavigate();
  if (model !== BLOG && model !== SERVICE) return null;
  return (
    <ImportButton
      apply={(blocks) => {
        sessionStorage.setItem('docx:' + model, JSON.stringify({ blocks, created: Date.now() }));
        navigate('/content-manager/collection-types/' + model + '/create');
      }}
    />
  );
}

function EditAction() {
  const { model } = useContentManagerContext();
  const location = useLocation();
  const change = useForm('DOCX', (state) => state.onChange);
  const rawValue = useForm('DOCX', (state) => state.values.contentBetterBlocks);
  const value = React.useMemo<Block[]>(() => {
    const parsed = typeof rawValue === 'string' && rawValue ? JSON.parse(rawValue) : rawValue;
    return Array.isArray(parsed) ? parsed : [];
  }, [rawValue]);
  const key = 'docx:' + model;
  useEffect(() => {
    if (!location.pathname.endsWith('/create')) return;
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    const { blocks, created } = JSON.parse(raw);
    if (
      Date.now() - created > 120000 ||
      !Array.isArray(blocks) ||
      value?.some((b) => b.type !== 'paragraph' || textOf(b).trim())
    ) {
      sessionStorage.removeItem(key);
      return;
    }
    const frame = requestAnimationFrame(() => change('contentBetterBlocks', JSON.stringify(blocks)));
    return () => cancelAnimationFrame(frame);
  }, [key, location.pathname, change, value]);
  if (model !== BLOG) return null;
  const existing = !!value?.some((b) => b.type !== 'paragraph' || textOf(b).trim());
  return (
    <ImportButton
      existing={existing}
      apply={(blocks, append) =>
        change('contentBetterBlocks', JSON.stringify(append ? [...value, ...blocks] : blocks))
      }
    />
  );
}

// Better Blocks 0.23 initializes local Slate state only on mount. Remount
// on external form updates, never on the editor's own debounced changes.
type InputProps = { name: string; value: unknown; onChange: (event: { target: { value: string } }) => void };
type InputModule = { default: React.ComponentType<InputProps & React.RefAttributes<unknown>> };
type Registry = { get: (uid: string) => { components: { Input: () => Promise<InputModule> } } };
function bindBetterBlocks(registry: Registry) {
  const field = registry.get('plugin::better-blocks.better-blocks');
  if (!field) return;
  const load = field.components.Input;
  field.components.Input = async () => {
    const { default: Editor } = await load();
    const Input = React.forwardRef<unknown, InputProps>((props, ref) => {
      const last = useRef(props.value);
      const [revision, setRevision] = useState(0);
      React.useLayoutEffect(() => {
        if (props.name === 'contentBetterBlocks' && last.current !== props.value) {
          last.current = props.value;
          setRevision((n) => n + 1);
        }
      }, [props.name, props.value]);
      return (
        <Editor
          {...props}
          key={revision}
          ref={ref}
          onChange={(event) => {
            last.current = event.target.value;
            props.onChange(event);
          }}
        />
      );
    });
    Input.displayName = 'SyncedBetterBlocks';
    return { default: Input };
  };
}

let registry: Registry;
export default {
  register(app: { customFields: Registry }) {
    registry = app.customFields;
  },
  bootstrap(app: {
    getPlugin: (name: string) => {
      injectComponent: (
        view: string,
        zone: string,
        config: { name: string; Component: React.ComponentType },
      ) => void;
    };
  }) {
    bindBetterBlocks(registry);
    installWordTableClipboardBridge();
    const cm = app.getPlugin('content-manager');
    cm.injectComponent('listView', 'actions', { name: 'docx-importer-list', Component: ListAction });
    cm.injectComponent('editView', 'right-links', { name: 'docx-importer-form', Component: EditAction });
  },
};
