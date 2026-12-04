import { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, File } from 'lucide-react';
import { requestBlob } from '../api/client.js';

const TREE_ICON_STYLE = { display: 'inline', verticalAlign: 'text-bottom', marginRight: '0.25rem' };

/** Build a nested tree from flat file paths. Folders first, then alphabetical. */
function buildTree(files) {
  const root = { name: '', path: '', type: 'dir', children: [] };
  for (const f of files || []) {
    const parts = String(f.path).split('/').filter(Boolean);
    let node = root;
    parts.forEach((part, i) => {
      const isFile = i === parts.length - 1;
      const path = parts.slice(0, i + 1).join('/');
      let child = node.children.find((c) => c.name === part && c.type === (isFile ? 'file' : 'dir'));
      if (!child) {
        child = isFile
          ? { name: part, path, type: 'file', file: f }
          : { name: part, path, type: 'dir', children: [] };
        node.children.push(child);
      }
      node = child;
    });
  }
  const sort = (n) => {
    if (n.type !== 'dir') return;
    n.children.sort((a, b) =>
      a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name),
    );
    n.children.forEach(sort);
  };
  sort(root);
  return root;
}

/** Flatten visible nodes (respecting collapsed folders) with depth. */
function flatten(node, collapsed, depth = 0, out = []) {
  for (const c of node.children) {
    out.push({ node: c, depth });
    if (c.type === 'dir' && !collapsed.has(c.path)) flatten(c, collapsed, depth + 1, out);
  }
  return out;
}

function byteSize(s) {
  return new TextEncoder().encode(s ?? '').length;
}

function formatSize(n) {
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

function lineCount(s) {
  if (!s) return 0;
  const lines = s.split('\n').length;
  return s.endsWith('\n') ? lines - 1 : lines;
}

export default function CodePreview({ summonId, files = [] }) {
  const tree = useMemo(() => buildTree(files), [files]);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [selectedPath, setSelectedPath] = useState(null);
  const [focusPath, setFocusPath] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);
  const itemRefs = useRef({});

  const visible = useMemo(() => flatten(tree, collapsed), [tree, collapsed]);
  const selected = files.find((f) => f.path === selectedPath) || null;
  const tabPath =
    visible.find((v) => v.node.path === focusPath)?.node.path ??
    visible.find((v) => v.node.path === selectedPath)?.node.path ??
    visible[0]?.node.path;

  const focusItem = (path) => {
    setFocusPath(path);
    itemRefs.current[path]?.focus();
  };

  const toggle = (path, open) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      const shouldOpen = open ?? next.has(path);
      if (shouldOpen) next.delete(path);
      else next.add(path);
      return next;
    });

  const activate = (node) => {
    if (node.type === 'dir') toggle(node.path);
    else setSelectedPath(node.path);
  };

  const onKeyDown = (e, index) => {
    const { node } = visible[index];
    const isOpen = node.type === 'dir' && !collapsed.has(node.path);
    switch (e.key) {
      case 'ArrowDown':
        if (visible[index + 1]) focusItem(visible[index + 1].node.path);
        break;
      case 'ArrowUp':
        if (index > 0) focusItem(visible[index - 1].node.path);
        break;
      case 'Home':
        focusItem(visible[0].node.path);
        break;
      case 'End':
        focusItem(visible[visible.length - 1].node.path);
        break;
      case 'ArrowRight':
        if (node.type === 'dir') {
          if (!isOpen) toggle(node.path, true);
          else if (node.children.length) focusItem(node.children[0].path);
        }
        break;
      case 'ArrowLeft':
        if (isOpen) toggle(node.path, false);
        else {
          const depth = visible[index].depth;
          for (let i = index - 1; i >= 0; i -= 1) {
            if (visible[i].depth < depth) {
              focusItem(visible[i].node.path);
              break;
            }
          }
        }
        break;
      case 'Enter':
      case ' ':
        activate(node);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const download = async () => {
    setDownloading(true);
    setError(null);
    let url;
    try {
      const blob = await requestBlob(`/api/summons/${encodeURIComponent(summonId)}/download`);
      url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `resurrected-${summonId}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      setError(e?.message || 'Download failed.');
    } finally {
      if (url) URL.revokeObjectURL(url);
      setDownloading(false);
    }
  };

  return (
    <section
      className="overflow-hidden rounded-2xl border border-bone/15 bg-surface/70 text-bone"
      aria-label="Generated code"
    >
      <div className="flex items-center justify-between gap-2 border-b border-moss p-3 sm:px-5">
        <h2 className="font-body text-lg font-semibold">Resurrected code</h2>
        <button
          type="button"
          onClick={download}
          disabled={downloading || files.length === 0}
          className="rounded-sm border border-spectral px-3 py-1 text-spectral hover:bg-spectral hover:text-crypt disabled:opacity-50"
        >
          {downloading ? 'Preparing…' : 'Download ZIP'}
        </button>
      </div>
      {error && (
        <p role="alert" className="border-b border-blood p-2 text-sm text-red-300">
          {error}
        </p>
      )}
      {files.length === 0 ? (
        <p className="p-3 text-sm">No generated files yet.</p>
      ) : (
        <div className="grid md:grid-cols-[16rem_1fr]">
          <ul
            role="tree"
            aria-label="Generated files"
            className="max-h-96 overflow-auto border-r border-moss p-1 font-mono text-sm"
          >
            {visible.map(({ node, depth }, index) => {
              const isDir = node.type === 'dir';
              const isOpen = isDir && !collapsed.has(node.path);
              return (
                <li
                  key={`${node.type}:${node.path}`}
                  role="treeitem"
                  aria-level={depth + 1}
                  aria-expanded={isDir ? isOpen : undefined}
                  aria-selected={!isDir ? node.path === selectedPath : undefined}
                  tabIndex={node.path === tabPath ? 0 : -1}
                  ref={(el) => {
                    itemRefs.current[node.path] = el;
                  }}
                  onKeyDown={(e) => onKeyDown(e, index)}
                  onFocus={() => setFocusPath(node.path)}
                  onClick={(e) => {
                    e.stopPropagation();
                    activate(node);
                  }}
                  style={{ paddingLeft: `${depth * 12 + 4}px` }}
                  className={`cursor-pointer rounded-sm px-1 py-0.5 outline-hidden focus:ring-1 focus:ring-spectral ${
                    node.path === selectedPath ? 'bg-moss text-spectral' : 'hover:bg-moss/50'
                  }`}
                >
                  <span aria-hidden="true">
                    {isDir ? (
                      isOpen ? (
                        <ChevronDown size={14} style={TREE_ICON_STYLE} aria-hidden="true" />
                      ) : (
                        <ChevronRight size={14} style={TREE_ICON_STYLE} aria-hidden="true" />
                      )
                    ) : (
                      <File size={14} style={TREE_ICON_STYLE} aria-hidden="true" />
                    )}
                  </span>
                  {node.name}
                </li>
              );
            })}
          </ul>
          <div className="min-w-0 p-2">
            {selected ? (
              <>
                <p className="mb-1 text-xs text-bone/70">
                  {selected.path} · {lineCount(selected.content)} lines ·{' '}
                  {formatSize(byteSize(selected.content))}
                </p>
                <pre className="max-h-96 overflow-auto rounded-sm bg-black/40 p-2 text-sm">
                  <code>{selected.content}</code>
                </pre>
              </>
            ) : (
              <p className="text-sm text-bone/70">Select a file to preview it.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
